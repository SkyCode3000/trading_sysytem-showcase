import type { CreateBotRequest } from '../../lib/api'
import type { BotBuilderSeed } from './botBuilderTypes'

export const DEFAULT_SYMBOL = 'BTCUSDT'
export const DEFAULT_TIMEFRAME = '1h'
export const DEFAULT_HISTORY_LIMIT = 500

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

export const parseHistoryLimit = (seed?: BotBuilderSeed | null) =>
  isFiniteNumber(seed?.historyLimit)
    ? Math.max(100, Math.trunc(seed.historyLimit))
    : DEFAULT_HISTORY_LIMIT

export const normalizeSeedInputs = (seed?: BotBuilderSeed | null) =>
  seed?.inputs && typeof seed.inputs === 'object' ? seed.inputs : {}

export type BuildCreateBotRequestInput = {
  scriptId: string
  symbol: string
  timeframe: string
  inputValues: Record<string, unknown>
  historyLimit: number
}

export const buildCreateBotRequest = ({
  scriptId,
  symbol,
  timeframe,
  inputValues,
  historyLimit,
}: BuildCreateBotRequestInput): CreateBotRequest => ({
  script_id: scriptId,
  symbol,
  timeframe,
  mode: 'strategy',
  config: {
    inputs: inputValues,
    history_limit: historyLimit,
  },
})

export const formatCount = (value: number) => value.toLocaleString(undefined)

export const formatTimeframeLabel = (timeframe: string) => timeframe.toUpperCase()

export const pickerButtonClassName =
  'group flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.42)] px-3.5 py-3 text-left transition hover:border-primary/16 hover:bg-[hsl(var(--surface-soft)/0.7)]'
