export interface RunBacktestParams {
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  range?: { from: number; to: number }
  engine?: 'cpu' | 'gpu' | 'auto'
  code?: string
  startRealtime?: boolean
  forceCompile?: boolean
  historyScope?: 'loaded'
  historyLimit?: number
  /** If true, API_UNREACHABLE errors are not shown in the global error banner. Used for background history recomputes triggered by scroll. */
  silent?: boolean
  /** Background runs must not interrupt an active user-triggered run. */
  background?: boolean
}
