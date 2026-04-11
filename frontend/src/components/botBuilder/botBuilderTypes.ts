export type BotBuilderSeed = {
  strategyId?: string | null
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  historyLimit?: number
}
