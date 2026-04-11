export type BotBuilderSeed = {
  scriptId?: string | null
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  historyLimit?: number
}
