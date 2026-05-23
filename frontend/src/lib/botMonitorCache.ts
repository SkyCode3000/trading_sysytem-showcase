import type { CompileResponse, ScriptMetadata, Syminfo } from './apiTypes'
import type { BacktestResult, OhlcvBar } from '../store/appStore.types'

const MONITOR_SEED_TTL_MS = 60_000
const COMPILE_TTL_MS = 5 * 60_000
const MAX_MONITOR_SEEDS = 16
const MAX_COMPILE_RESULTS = 16

export type BotMonitorCacheKeyParams = {
  scriptId: string
  scriptVersion: number
  scriptUpdatedAt: number
  symbol: string
  timeframe: string
  inputs?: Record<string, unknown>
  historyLimit: number
  liveBoundaryTime?: number | null
}

export type BotMonitorCompileKeyParams = {
  scriptId: string
  scriptVersion: number
  scriptUpdatedAt: number
  pineVersion?: string
}

export type BotMonitorSeed = {
  bars: OhlcvBar[]
  syminfo: Syminfo | null
  result: BacktestResult | null
  scriptMetadata: ScriptMetadata | null
}

type TimedEntry<T> = {
  value: T
  createdAt: number
}

const monitorSeeds = new Map<string, TimedEntry<BotMonitorSeed>>()
const compileResults = new Map<string, TimedEntry<CompileResponse>>()

const stableSerialize = (value: unknown): string => {
  if (value === null) return 'null'
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

const normalizeSymbol = (symbol: string) => symbol.trim().toUpperCase()
const normalizeTimeframe = (timeframe: string) => timeframe.trim().toLowerCase()

const pruneMap = <T>(map: Map<string, TimedEntry<T>>, maxEntries: number) => {
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value as string | undefined
    if (!oldestKey) return
    map.delete(oldestKey)
  }
}

const readEntry = <T>(
  map: Map<string, TimedEntry<T>>,
  key: string,
  ttlMs: number,
  now = Date.now(),
): T | null => {
  const entry = map.get(key)
  if (!entry) return null
  if (now - entry.createdAt > ttlMs) {
    map.delete(key)
    return null
  }
  map.delete(key)
  map.set(key, entry)
  return entry.value
}

export const buildBotMonitorCacheKey = ({
  scriptId,
  scriptVersion,
  scriptUpdatedAt,
  symbol,
  timeframe,
  inputs,
  historyLimit,
  liveBoundaryTime,
}: BotMonitorCacheKeyParams) =>
  [
    'bot-monitor-v2-full-chart',
    scriptId,
    scriptVersion,
    scriptUpdatedAt,
    normalizeSymbol(symbol),
    normalizeTimeframe(timeframe),
    historyLimit,
    liveBoundaryTime ?? 'no-boundary',
    stableSerialize(inputs ?? {}),
  ].join('|')

export const buildBotMonitorCompileKey = ({
  scriptId,
  scriptVersion,
  scriptUpdatedAt,
  pineVersion,
}: BotMonitorCompileKeyParams) =>
  ['bot-compile', scriptId, scriptVersion, scriptUpdatedAt, pineVersion ?? 'auto'].join('|')

export const readBotMonitorSeed = (key: string, now = Date.now()) =>
  readEntry(monitorSeeds, key, MONITOR_SEED_TTL_MS, now)

export const writeBotMonitorSeed = (
  key: string,
  value: BotMonitorSeed,
  now = Date.now(),
) => {
  monitorSeeds.set(key, { value, createdAt: now })
  pruneMap(monitorSeeds, MAX_MONITOR_SEEDS)
}

export const readBotMonitorCompile = (key: string, now = Date.now()) =>
  readEntry(compileResults, key, COMPILE_TTL_MS, now)

export const writeBotMonitorCompile = (
  key: string,
  value: CompileResponse,
  now = Date.now(),
) => {
  compileResults.set(key, { value, createdAt: now })
  pruneMap(compileResults, MAX_COMPILE_RESULTS)
}

export const evictBotMonitorCompile = (key: string) => {
  compileResults.delete(key)
}

export const clearBotMonitorCache = () => {
  monitorSeeds.clear()
  compileResults.clear()
}
