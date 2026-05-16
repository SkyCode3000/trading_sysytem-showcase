import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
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

const args = parseArgs(process.argv.slice(2))
const presetName = args.preset ?? 'telegram-crisp-1440'
const preset = PRESETS[presetName]

if (!preset) {
  throw new Error(`Unknown preset "${presetName}". Use one of: ${Object.keys(PRESETS).join(', ')}`)
}

if (process.platform !== 'win32') {
  throw new Error('The high-quality visible recorder currently uses ffmpeg gdigrab and expects Windows.')
}

const captureWidth = readPositiveInt(process.env.PINE_DEMO_CAPTURE_WIDTH ?? args.captureWidth, preset.width)
const captureHeight = readPositiveInt(process.env.PINE_DEMO_CAPTURE_HEIGHT ?? args.captureHeight, preset.height)
const offsetX = readInt(process.env.PINE_DEMO_CAPTURE_X ?? args.captureX, 0)
const offsetY = readInt(process.env.PINE_DEMO_CAPTURE_Y ?? args.captureY, 0)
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
const syncId = `${process.pid}-${Date.now()}`
const readyFile = path.join(outputDir, `.pine-demo-recorder-${syncId}.ready`)
const startFile = path.join(outputDir, `.pine-demo-recorder-${syncId}.start`)
let ffmpeg = null
let playwright = null
let stopping = false

console.log(`Recording visible screen region ${captureWidth}x${captureHeight}+${offsetX},${offsetY}`)
console.log(`Output: ${output}`)
console.log('Watch the browser. Press Ctrl+C here to cancel the take.')

process.once('SIGINT', async () => {
  if (stopping) return
  stopping = true
  console.log('\nCancelling take...')
  if (playwright && !playwright.killed) playwright.kill('SIGTERM')
  if (ffmpeg && !ffmpeg.killed) await stopFfmpeg(ffmpeg).catch(() => ffmpeg.kill('SIGTERM'))
  process.exit(130)
})

try {
  await rm(readyFile, { force: true })
  await rm(startFile, { force: true })

  playwright = spawn(
    'corepack',
    [
      'pnpm',
      'exec',
      'playwright',
      'test',
      'e2e/demoRecording.spec.ts',
      '--project=chromium',
      '--headed',
      '--reporter=line',
    ],
    {
      env: {
        ...process.env,
        PINE_DEMO_WIDTH: String(captureWidth),
        PINE_DEMO_HEIGHT: String(captureHeight),
        PINE_DEMO_FULLSCREEN: '1',
        PINE_DEMO_PLAYWRIGHT_VIDEO: '0',
        PINE_DEMO_READY_FILE: readyFile,
        PINE_DEMO_START_FILE: startFile,
        PWTEST_HTML_REPORT_OPEN: 'never',
      },
      shell: process.platform === 'win32',
      stdio: 'inherit',
    },
  )

  await waitForFile(readyFile, playwright, 45_000)

  ffmpeg = spawn(
    ffmpegBinary,
    [
      '-y',
      '-f',
      'gdigrab',
      '-framerate',
      String(preset.fps),
      '-offset_x',
      String(offsetX),
      '-offset_y',
      String(offsetY),
      '-video_size',
      `${captureWidth}x${captureHeight}`,
      '-i',
      'desktop',
      '-vf',
      `scale=${preset.width}:${preset.height}:flags=lanczos`,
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
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(preset.fps),
      '-movflags',
      '+faststart',
      '-an',
      output,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  )

  await delay(700)
  await writeFile(startFile, 'start')

  const exitCode = await waitForExit(playwright)
  await delay(700)
  await stopFfmpeg(ffmpeg)

  if (exitCode !== 0) {
    throw new Error(`Playwright demo exited with code ${exitCode}`)
  }

  const outputStats = await stat(output)
  console.log(`Crisp Telegram MP4 saved to: ${output}`)
  console.log(`Output size: ${formatBytes(outputStats.size)}`)
} catch (error) {
  if (playwright && !playwright.killed) playwright.kill('SIGTERM')
  if (ffmpeg && !ffmpeg.killed) await stopFfmpeg(ffmpeg).catch(() => ffmpeg.kill('SIGTERM'))
  throw error
} finally {
  await rm(readyFile, { force: true }).catch(() => {})
  await rm(startFile, { force: true }).catch(() => {})
}

function parseArgs(rawArgs) {
  const parsed = {}
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index]
    if (!arg.startsWith('--')) continue
    const key = arg.slice(2)
    const next = rawArgs[index + 1]
    if (!next || next.startsWith('--')) {
      parsed[key] = '1'
      continue
    }
    parsed[key] = next
    index += 1
  }
  return parsed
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

function runCommand(command, commandArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited with code ${code}`))))
  })
}

function waitForExit(child) {
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('exit', resolve)
  })
}

function stopFfmpeg(child) {
  if (child.exitCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    child.once('exit', resolve)
    child.stdin?.write('q')
    child.stdin?.end()
  })
}

async function waitForFile(file, child, timeoutMs) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Playwright demo exited before recorder was ready with code ${child.exitCode}`)
    }
    if (await fileExists(file)) return
    await delay(100)
  }
  throw new Error('Timed out waiting for the Playwright demo window to be ready.')
}

async function fileExists(file) {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}

function readPositiveInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function readInt(value, fallback) {
  const parsed = Number.parseInt(value ?? '', 10)
  return Number.isFinite(parsed) ? parsed : fallback
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
