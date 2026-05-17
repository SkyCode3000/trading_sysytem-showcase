import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import ffmpegPath from 'ffmpeg-static'

const PRESETS = {
  'telegram-crisp-1080': {
    width: 1920,
    height: 1080,
    fps: 60,
    crf: 16,
    maxrate: '18M',
    bufsize: '36M',
  },
  'telegram-crisp-1440': {
    width: 2560,
    height: 1440,
    fps: 60,
    crf: 16,
    maxrate: '32M',
    bufsize: '64M',
  },
}

const COLOR_FILTER = 'eq=contrast=1.05:saturation=1.18:brightness=0.01,format=yuv420p'

const args = parseArgs(process.argv.slice(2))
const presetName = args.preset ?? 'telegram-crisp-1440'
const preset = PRESETS[presetName]

if (!preset) {
  throw new Error(`Unknown preset "${presetName}". Use one of: ${Object.keys(PRESETS).join(', ')}`)
}

const captureWidth = readPositiveInt(process.env.PINE_DEMO_CAPTURE_WIDTH ?? args.captureWidth, preset.width)
const captureHeight = readPositiveInt(process.env.PINE_DEMO_CAPTURE_HEIGHT ?? args.captureHeight, preset.height)
const captureMode =
  args.captureMode ?? process.env.PINE_DEMO_CAPTURE_MODE ?? (process.platform === 'win32' ? 'desktop' : 'playwright')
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
const videoEncoder = resolveVideoEncoder(ffmpegBinary)
const startedAt = Date.now()

console.log(`Recording ${captureMode} demo video at ${captureWidth}x${captureHeight}`)
console.log(`Using ${videoEncoder} encoder`)
console.log(`Output: ${output}`)
console.log('Watch the browser. Press Ctrl+C here to cancel the take.')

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
  const playwright = spawnCommand('corepack', playwrightArgs, {
    env: {
      ...process.env,
      PINE_DEMO_WIDTH: String(captureWidth),
      PINE_DEMO_HEIGHT: String(captureHeight),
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
    const desktopSize = resolveDesktopCaptureSize(captureWidth, captureHeight)
    console.log(`Capturing desktop source at ${desktopSize.width}x${desktopSize.height}`)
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
        '0',
        '-offset_y',
        '0',
        '-video_size',
        `${desktopSize.width}x${desktopSize.height}`,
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
  await runCommand('corepack', playwrightArgs, {
    env: {
      ...process.env,
      PINE_DEMO_WIDTH: String(captureWidth),
      PINE_DEMO_HEIGHT: String(captureHeight),
      PINE_DEMO_FULLSCREEN: '1',
      PINE_DEMO_PLAYWRIGHT_VIDEO: '1',
      PINE_DEMO_REQUIRE_REAL_AUTH: useMockDemo ? '0' : '1',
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
  await runCommand(ffmpegBinary, ['-y', '-i', input, ...encodeMp4Args({ encoder: videoEncoder, output, preset })])
}

function encodeMp4Args({ encoder, output, preset }) {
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
          'veryfast',
          '-crf',
          String(preset.crf),
          '-maxrate',
          preset.maxrate,
          '-bufsize',
          preset.bufsize,
        ]

  return [
    '-vf',
    `fps=${preset.fps},scale=${preset.width}:${preset.height}:flags=lanczos:out_color_matrix=bt709,${COLOR_FILTER}`,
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
    '-r',
    String(preset.fps),
    '-movflags',
    '+faststart',
    '-an',
    output,
  ]
}

function resolveDesktopCaptureSize(fallbackWidth, fallbackHeight) {
  const envWidth = readPositiveInt(process.env.PINE_DEMO_DESKTOP_WIDTH ?? args.desktopWidth, 0)
  const envHeight = readPositiveInt(process.env.PINE_DEMO_DESKTOP_HEIGHT ?? args.desktopHeight, 0)
  if (envWidth > 0 && envHeight > 0) {
    return { width: envWidth, height: envHeight }
  }

  if (process.platform !== 'win32') {
    return { width: fallbackWidth, height: fallbackHeight }
  }

  const result = spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      [
        '$monitors = Get-CimInstance Win32_DesktopMonitor |',
        'Where-Object { $_.ScreenWidth -and $_.ScreenHeight } |',
        'Sort-Object ScreenWidth, ScreenHeight -Descending |',
        'Select-Object -First 1;',
        'if ($monitors) { "$($monitors.ScreenWidth)x$($monitors.ScreenHeight)" }',
      ].join(' '),
    ],
    { encoding: 'utf8' },
  )
  const match = result.stdout.trim().match(/^(\d+)x(\d+)$/)
  if (!match) {
    return { width: fallbackWidth, height: fallbackHeight }
  }
  return {
    width: readPositiveInt(match[1], fallbackWidth),
    height: readPositiveInt(match[2], fallbackHeight),
  }
}

function resolveVideoEncoder(ffmpegBinary) {
  const requested = process.env.PINE_DEMO_VIDEO_ENCODER ?? args.encoder
  if (requested) return requested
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
