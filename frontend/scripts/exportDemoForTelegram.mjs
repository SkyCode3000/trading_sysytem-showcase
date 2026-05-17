import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import ffmpegPath from 'ffmpeg-static'

const PRESETS = {
  'telegram-1080': {
    width: 1920,
    height: 1080,
    crf: 17,
    maxrate: '14M',
    bufsize: '28M',
  },
  'telegram-1440': {
    width: 2560,
    height: 1440,
    crf: 17,
    maxrate: '28M',
    bufsize: '56M',
  },
}

const COLOR_FILTER = 'eq=contrast=1.05:saturation=1.18:brightness=0.01,format=yuv420p'

const args = parseArgs(process.argv.slice(2))
const presetName = args.preset ?? 'telegram-1080'
const preset = PRESETS[presetName]

if (!preset) {
  throw new Error(`Unknown preset "${presetName}". Use one of: ${Object.keys(PRESETS).join(', ')}`)
}

const ffmpegBinary = await resolveFfmpegBinary()

const frontendDir = process.cwd()
const input = args.input ? path.resolve(frontendDir, args.input) : await findLatestWebm(path.join(frontendDir, 'test-results'))
if (!input) {
  throw new Error('No .webm recording found. Run "corepack pnpm record:demo" first or pass --input <file>.')
}

const outputDir = path.resolve(frontendDir, args.outputDir ?? 'demo-recordings')
await mkdir(outputDir, { recursive: true })

const output =
  args.output ??
  path.join(
    outputDir,
    `pine-demo-telegram-${preset.height}p-${new Date().toISOString().replace(/[:.]/g, '-')}.mp4`,
  )

await runFfmpeg([
  '-y',
  '-i',
  input,
  '-vf',
  `scale='min(${preset.width},iw)':-2:flags=lanczos:out_color_matrix=bt709,${COLOR_FILTER}`,
  '-c:v',
  'libx264',
  '-preset',
  'medium',
  '-crf',
  String(preset.crf),
  '-maxrate',
  preset.maxrate,
  '-bufsize',
  preset.bufsize,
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
  '-movflags',
  '+faststart',
  '-an',
  output,
])

const outputStats = await stat(output)
console.log(`Telegram MP4 saved to: ${output}`)
console.log(`Output size: ${formatBytes(outputStats.size)}`)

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

async function findLatestWebm(rootDir) {
  if (!existsSync(rootDir)) return null
  const found = []
  await collectWebm(rootDir, found)
  found.sort((left, right) => right.mtimeMs - left.mtimeMs)
  return found[0]?.file ?? null
}

async function collectWebm(dir, found) {
  const entries = await readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      await collectWebm(fullPath, found)
      continue
    }
    if (!entry.isFile() || !entry.name.endsWith('.webm')) continue
    const fileStats = await stat(fullPath)
    found.push({ file: fullPath, mtimeMs: fileStats.mtimeMs })
  }
}

function runFfmpeg(ffmpegArgs) {
  return runCommand(ffmpegBinary, ffmpegArgs)
}

async function resolveFfmpegBinary() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH
  }

  if (ffmpegPath && existsSync(ffmpegPath)) {
    return ffmpegPath
  }

  if (ffmpegPath) {
    const installScript = path.join(path.dirname(ffmpegPath), 'install.js')
    if (existsSync(installScript)) {
      console.log('ffmpeg binary is missing; downloading it via ffmpeg-static...')
      await runCommand(process.execPath, [installScript])
      if (existsSync(ffmpegPath)) return ffmpegPath
    }
  }

  throw new Error(
    'No ffmpeg binary found. Install ffmpeg or set FFMPEG_PATH to a local ffmpeg executable.',
  )
}

function runCommand(command, commandArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code) => {
      if (code === 0) {
        resolve()
        return
      }
      reject(new Error(`ffmpeg exited with code ${code}`))
    })
  })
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
