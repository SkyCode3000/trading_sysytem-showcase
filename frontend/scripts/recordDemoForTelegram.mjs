import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import ffmpegPath from 'ffmpeg-static'

const PRESETS = {
  'telegram-crisp-1080': {
    width: 1920,
    height: 1080,
    fps: 30,
    crf: 19,
    maxrate: '8M',
    bufsize: '16M',
    x264Preset: 'slow',
  },
  'telegram-crisp-1440': {
    width: 2560,
    height: 1440,
    fps: 30,
    crf: 19,
    maxrate: '12M',
    bufsize: '24M',
    x264Preset: 'slow',
  },
}

const COLOR_FILTER = 'eq=contrast=1.04:saturation=1.12:brightness=0.005,unsharp=3:3:0.25:3:3:0.0,format=yuv420p'

const args = parseArgs(process.argv.slice(2))
const presetName = args.preset ?? 'telegram-crisp-1440'
const preset = PRESETS[presetName]

if (!preset) {
  throw new Error(`Unknown preset "${presetName}". Use one of: ${Object.keys(PRESETS).join(', ')}`)
}

const captureWidth = readPositiveInt(process.env.PINE_DEMO_CAPTURE_WIDTH ?? args.captureWidth, preset.width)
const captureHeight = readPositiveInt(process.env.PINE_DEMO_CAPTURE_HEIGHT ?? args.captureHeight, preset.height)
const captureMode = args.captureMode ?? process.env.PINE_DEMO_CAPTURE_MODE ?? 'playwright'
const DEFAULT_DEMO_USER_EMAIL = 'code.fmx@gmail.com'
const useMockDemo = process.env.PINE_DEMO_USE_MOCKS === '1' || args.mockDemo === '1'
const userEmail = process.env.PINE_DEMO_USER_EMAIL ?? args.userEmail ?? (useMockDemo ? undefined : DEFAULT_DEMO_USER_EMAIL)
const userPassword = process.env.PINE_DEMO_USER_PASSWORD ?? args.userPassword
if (!useMockDemo && (!userEmail || !userPassword)) {
  throw new Error(
    `Real demo auth is required. Set PINE_DEMO_USER_PASSWORD for ${userEmail ?? DEFAULT_DEMO_USER_EMAIL}, or pass --mock-demo 1 to use fallback scripts.`,
  )
}
const outputDir = path.resolve(process.cwd(), args.outputDir ?? 'demo-recordings')
await mkdir(outputDir, { recursive: true })

const output = path.resolve(
  process.cwd(),
  args.output ??
    path.join(
      outputDir,
      `pine-demo-crisp-${preset.height}p-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`,
    ),
)

const ffmpegBinary = await resolveFfmpegBinary()
const videoEncoder = resolveVideoEncoder(ffmpegBinary, captureMode)
const startedAt = Date.now()

console.log(`Recording ${captureMode} demo video at ${captureWidth}x${captureHeight}`)
console.log(`Using ${videoEncoder} encoder`)
console.log(`Output: ${output}`)
console.log(
  captureMode === 'desktop'
    ? 'Watch the captured monitor. Press Ctrl+C here to cancel the take.'
    : 'Recording the Playwright viewport. Other windows and monitor layout will not affect the MP4.',
)

const playwrightArgs = [
  'pnpm',
  'exec',
  'playwright',
  'test',
  'e2e/demoRecording.spec.ts',
  '--project=chromium',
  '--headed',
  '--reporter=line',
]

if (captureMode === 'desktop') {
  await recordDesktopDemo({ captureHeight, captureWidth, ffmpegBinary, output, playwrightArgs, preset, useMockDemo, userEmail, userPassword })
} else {
  await recordPlaywrightVideo({ captureHeight, captureWidth, ffmpegBinary, output, playwrightArgs, preset, startedAt, useMockDemo, userEmail, userPassword })
}

const outputStats = await stat(output)
console.log(`Crisp Telegram MP4 saved to: ${output}`)
console.log(`Output size: ${formatBytes(outputStats.size)}`)

function parseArgs(rawArgs) {
  const parsed = {}
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    const normalizedKey = key.replace(/-([a-z])/g, (_, char) => char.toUpperCase())
    const next = rawArgs[index + 1]
    if (!next || next.startsWith('--')) {
      parsed[key] = '1'
      parsed[normalizedKey] = '1'
      continue
    }
    parsed[key] = next
    parsed[normalizedKey] = next
    index += 1
  }
  return parsed
}

async function recordDesktopDemo({
  captureHeight,
  captureWidth,
  ffmpegBinary,
  output,
  playwrightArgs,
  preset,
  useMockDemo,
  userEmail,
  userPassword,
}) {
  if (process.platform !== 'win32') {
    throw new Error('Desktop capture mode currently uses gdigrab and is only supported on Windows.')
  }

  const syncDir = path.join(path.dirname(output), `.demo-recorder-${Date.now()}`)
  await mkdir(syncDir, { recursive: true })
  const readyFile = path.join(syncDir, 'ready')
  const startFile = path.join(syncDir, 'start')
  const doneFile = path.join(syncDir, 'done')
  const captureArea = resolveDesktopCaptureArea(captureWidth, captureHeight)
  const playwright = spawnCommand('corepack', playwrightArgs, {
    env: {
      ...process.env,
      PINE_DEMO_WIDTH: String(captureWidth),
      PINE_DEMO_HEIGHT: String(captureHeight),
      PINE_DEMO_WINDOW_X: '0',
      PINE_DEMO_WINDOW_Y: '0',
      PINE_DEMO_FULLSCREEN: '1',
      PINE_DEMO_PLAYWRIGHT_VIDEO: '0',
      PINE_DEMO_DESKTOP_CAPTURE: '1',
      PINE_DEMO_READY_FILE: readyFile,
      PINE_DEMO_START_FILE: startFile,
      PINE_DEMO_DONE_FILE: doneFile,
      PINE_DEMO_REQUIRE_REAL_AUTH: useMockDemo ? '0' : '1',
      ...(userEmail ? { PINE_DEMO_USER_EMAIL: userEmail } : {}),
      ...(userPassword ? { PINE_DEMO_USER_PASSWORD: userPassword } : {}),
      PWTEST_HTML_REPORT_OPEN: 'never',
    },
    shell: true,
    stdio: 'inherit',
  })

  let recorder
  try {
    await waitForFile(readyFile, 45_000)
    console.log(
      `Capturing desktop source at ${captureArea.width}x${captureArea.height} from ${captureArea.x},${captureArea.y}`,
    )
    recorder = spawnCommand(
      ffmpegBinary,
      [
        '-y',
        '-f',
        'gdigrab',
        '-draw_mouse',
        '0',
        '-framerate',
        String(preset.fps),
        '-offset_x',
        String(captureArea.x),
        '-offset_y',
        String(captureArea.y),
        '-video_size',
        `${captureArea.width}x${captureArea.height}`,
        '-i',
        'desktop',
        ...encodeMp4Args({ encoder: videoEncoder, output, preset }),
      ],
      {
        stdio: ['pipe', 'inherit', 'inherit'],
      },
    )
    await writeFile(startFile, 'start')
    const completion = await Promise.race([
      waitForFile(doneFile, 180_000).then(() => ({ type: 'done' })),
      waitForExit(playwright).then((code) => ({ type: 'exit', code })),
    ])
    await stopRecorder(recorder)
    const playwrightCode = completion.type === 'exit' ? completion.code : await waitForExit(playwright)
    if (playwrightCode !== 0) {
      throw new Error(`corepack exited with code ${playwrightCode}`)
    }
  } catch (error) {
    playwright.kill()
    if (recorder) await stopRecorder(recorder)
    throw error
  }
}

async function recordPlaywrightVideo({
  captureHeight,
  captureWidth,
  ffmpegBinary,
  output,
  playwrightArgs,
  preset,
  startedAt,
  useMockDemo,
  userEmail,
  userPassword,
}) {
  const syncDir = path.join(path.dirname(output), `.demo-playwright-recorder-${Date.now()}`)
  await mkdir(syncDir, { recursive: true })
  const zeroFile = path.join(syncDir, 'video-zero.json')
  const startFile = path.join(syncDir, 'ready-frame.json')

  await runCommand('corepack', playwrightArgs, {
    env: {
      ...process.env,
      PINE_DEMO_WIDTH: String(captureWidth),
      PINE_DEMO_HEIGHT: String(captureHeight),
      PINE_DEMO_WINDOW_X: '0',
      PINE_DEMO_WINDOW_Y: '0',
      PINE_DEMO_FULLSCREEN: '0',
      PINE_DEMO_PLAYWRIGHT_VIDEO: '1',
      PINE_DEMO_REQUIRE_REAL_AUTH: useMockDemo ? '0' : '1',
      PINE_DEMO_PLAYWRIGHT_ZERO_FILE: zeroFile,
      PINE_DEMO_PLAYWRIGHT_START_FILE: startFile,
      ...(userEmail ? { PINE_DEMO_USER_EMAIL: userEmail } : {}),
      ...(userPassword ? { PINE_DEMO_USER_PASSWORD: userPassword } : {}),
      PWTEST_HTML_REPORT_OPEN: 'never',
    },
    shell: process.platform === 'win32',
  })

  const input = await findLatestWebm(path.join(process.cwd(), 'test-results'), startedAt - 1_000)
  if (!input) {
    throw new Error('No fresh Playwright .webm recording found after the demo run.')
  }

  console.log(`Converting Playwright recording: ${input}`)
  const trimStartSeconds = await readPlaywrightTrimStartSeconds(zeroFile, startFile)
  if (trimStartSeconds > 0) {
    console.log(`Trimming recording start at ${trimStartSeconds.toFixed(2)}s so the video opens on the loaded Studio workspace.`)
  }
  await runCommand(ffmpegBinary, [
    '-y',
    ...(trimStartSeconds > 0 ? ['-ss', trimStartSeconds.toFixed(3)] : []),
    '-i',
    input,
    ...encodeMp4Args({ encoder: videoEncoder, output, preset, preserveInputFps: true }),
  ])
}

async function readPlaywrightTrimStartSeconds(zeroFile, startFile) {
  try {
    const zero = JSON.parse(await readFile(zeroFile, 'utf8'))
    const start = JSON.parse(await readFile(startFile, 'utf8'))
    const zeroMs = Number(zero.wallTimeMs)
    const startMs = Number(start.wallTimeMs)
    if (!Number.isFinite(zeroMs) || !Number.isFinite(startMs) || startMs <= zeroMs) return 0

    const trimBiasSeconds = Number.parseFloat(
      process.env.PINE_DEMO_READY_TRIM_BIAS_SECONDS ?? args.readyTrimBiasSeconds ?? '0.35',
    )
    return Math.max(0, (startMs - zeroMs) / 1000 + (Number.isFinite(trimBiasSeconds) ? trimBiasSeconds : 0.35))
  } catch {
    return 0
  }
}

function encodeMp4Args({ encoder, output, preset, preserveInputFps = false }) {
  const explicitOutputFps = process.env.PINE_DEMO_OUTPUT_FPS ?? args.outputFps
  const outputFps = explicitOutputFps
    ? readPositiveInt(explicitOutputFps, preset.fps)
    : preserveInputFps
      ? null
      : preset.fps
  const videoFilters = [
    outputFps ? `fps=${outputFps}` : null,
    `scale=${preset.width}:${preset.height}:flags=lanczos:out_color_matrix=bt709`,
    COLOR_FILTER,
  ].filter(Boolean).join(',')
  const codecArgs =
    encoder === 'h264_nvenc'
      ? [
          '-c:v',
          'h264_nvenc',
          '-preset',
          'p5',
          '-tune',
          'hq',
          '-rc',
          'vbr',
          '-cq',
          String(Math.max(16, preset.crf)),
          '-b:v',
          '0',
          '-maxrate',
          preset.maxrate,
          '-bufsize',
          preset.bufsize,
          '-profile:v',
          'high',
        ]
      : [
          '-c:v',
          'libx264',
          '-preset',
          preset.x264Preset ?? 'slow',
          '-crf',
          String(preset.crf),
          '-maxrate',
          preset.maxrate,
          '-bufsize',
          preset.bufsize,
        ]

  return [
    '-vf',
    videoFilters,
    ...codecArgs,
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-color_range',
    'tv',
    ...(outputFps ? ['-r', String(outputFps)] : []),
    '-movflags',
    '+faststart',
    '-an',
    output,
  ]
}

function resolveDesktopCaptureArea(fallbackWidth, fallbackHeight) {
  const envX = readInt(process.env.PINE_DEMO_DESKTOP_X ?? args.desktopX, 0)
  const envY = readInt(process.env.PINE_DEMO_DESKTOP_Y ?? args.desktopY, 0)
  const envWidth = readPositiveInt(process.env.PINE_DEMO_DESKTOP_WIDTH ?? args.desktopWidth, 0)
  const envHeight = readPositiveInt(process.env.PINE_DEMO_DESKTOP_HEIGHT ?? args.desktopHeight, 0)
  if (envWidth > 0 && envHeight > 0) {
    return { x: envX, y: envY, width: envWidth, height: envHeight }
  }

  if (process.platform !== 'win32') {
    return { x: 0, y: 0, width: fallbackWidth, height: fallbackHeight }
  }

  return resolveWindowsDisplayArea() ?? { x: 0, y: 0, width: fallbackWidth, height: fallbackHeight }
}

function resolveWindowsDisplayArea() {
  const result = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      [
        'Add-Type -AssemblyName System.Windows.Forms;',
        '[System.Windows.Forms.Screen]::AllScreens |',
        'ForEach-Object {',
        '[PSCustomObject]@{',
        'DeviceName=$_.DeviceName;',
        'Primary=$_.Primary;',
        'X=$_.Bounds.X;',
        'Y=$_.Bounds.Y;',
        'Width=$_.Bounds.Width;',
        'Height=$_.Bounds.Height',
        '}',
        '} | ConvertTo-Json -Compress',
      ].join(' '),
    ],
    { encoding: 'utf8' },
  )

  try {
    const displays = JSON.parse(result.stdout.trim())
    const displayList = Array.isArray(displays) ? displays : [displays]
    const requestedDisplay = String(
      process.env.PINE_DEMO_DISPLAY ?? args.display ?? args.captureDisplay ?? 'primary',
    ).toLowerCase()
    const selected =
      displayList.find((display, index) => matchesDisplay(display, index, requestedDisplay)) ??
      displayList.find((display) => display.Primary) ??
      displayList[0]
    if (!selected) return null
    const width = readPositiveInt(selected.Width, 0)
    const height = readPositiveInt(selected.Height, 0)
    if (width <= 0 || height <= 0) return null
    return {
      x: readInt(selected.X, 0),
      y: readInt(selected.Y, 0),
      width,
      height,
    }
  } catch {
    return null
  }
}

function matchesDisplay(display, index, requestedDisplay) {
  if (requestedDisplay === 'primary' || requestedDisplay === 'laptop') return Boolean(display.Primary)
  if (requestedDisplay === String(index + 1) || requestedDisplay === String(index)) return true
  return String(display.DeviceName ?? '').toLowerCase().endsWith(requestedDisplay)
}

function resolveVideoEncoder(ffmpegBinary, mode) {
  const requested = process.env.PINE_DEMO_VIDEO_ENCODER ?? args.encoder
  if (requested) return requested
  if (mode === 'playwright') return 'libx264'
  if (process.platform !== 'win32') return 'libx264'

  const result = spawnSync(ffmpegBinary, ['-hide_banner', '-encoders'], { encoding: 'utf8' })
  const output = `${result.stdout}\n${result.stderr}`
  return output.includes('h264_nvenc') ? 'h264_nvenc' : 'libx264'
}

async function resolveFfmpegBinary() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH
  if (ffmpegPath && existsSync(ffmpegPath)) return ffmpegPath
  if (ffmpegPath) {
    const installScript = path.join(path.dirname(ffmpegPath), 'install.js')
    if (existsSync(installScript)) {
      console.log('ffmpeg binary is missing; downloading it via ffmpeg-static...')
      await runCommand(process.execPath, [installScript])
      if (existsSync(ffmpegPath)) return ffmpegPath
    }
  }
  throw new Error('No ffmpeg binary found. Install ffmpeg or set FFMPEG_PATH.')
}

function runCommand(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnCommand(command, commandArgs, options)
    child.once('error', reject)
    child.once('exit', (code) => {
      if (code === 0) {
        resolve()
        return
      }
      reject(new Error(`${command} exited with code ${code}`))
    })
  })
}

function spawnCommand(command, commandArgs, options = {}) {
  return spawn(command, commandArgs, { stdio: 'inherit', ...options })
}

function waitForExit(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', (code) => resolve(code))
  })
}

async function waitForFile(file, timeoutMs) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (existsSync(file)) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for ${file}`)
}

async function stopRecorder(recorder) {
  if (recorder.exitCode !== null || recorder.signalCode !== null) return
  recorder.stdin?.write('q')
  recorder.stdin?.end()
  const code = await waitForExit(recorder)
  if (code !== 0) {
    throw new Error(`ffmpeg exited with code ${code}`)
  }
}

async function findLatestWebm(rootDir, newerThanMs) {
  if (!existsSync(rootDir)) return null
  const found = []
  await collectWebm(rootDir, found, newerThanMs)
  found.sort((left, right) => right.mtimeMs - left.mtimeMs)
  return found[0]?.file ?? null
}

async function collectWebm(dir, found, newerThanMs) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectWebm(fullPath, found, newerThanMs)
      continue
    }
    if (!entry.isFile() || !entry.name.endsWith('.webm')) continue
    const fileStats = await stat(fullPath)
    if (fileStats.mtimeMs >= newerThanMs) {
      found.push({ file: fullPath, mtimeMs: fileStats.mtimeMs })
    }
  }
}

function readInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function readPositiveInt(value, fallback) {
  const parsed = readInt(value, fallback)
  return parsed > 0 ? parsed : fallback
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB']
  let size = bytes
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}
