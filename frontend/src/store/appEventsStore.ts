import { create } from 'zustand'

export type OptimizerRunUpdate = {
  run_id: string
  status: string
  processed_configs?: number | null
  total_configs?: number | null
  progress?: number | null
  queue_position?: number | null
  eta_ms?: number | null
  execution_time_ms?: number | null
  queued_at?: number | null
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
  partial_results?: unknown[] | null
}

export type BotUpdate = {
  bot_id: string
  status: string
  stats: Record<string, unknown> | null
  updated_at: number
}

type AppEventsState = {
  optimizerRuns: Record<string, OptimizerRunUpdate>
  lastOptimizerUpdate: OptimizerRunUpdate | null
  botUpdates: Record<string, BotUpdate>
  lastBotUpdate: BotUpdate | null
  applyOptimizerUpdate: (update: OptimizerRunUpdate) => void
  applyBotUpdate: (update: BotUpdate) => void
}

export const useAppEventsStore = create<AppEventsState>((set) => ({
  optimizerRuns: {},
  lastOptimizerUpdate: null,
  botUpdates: {},
  lastBotUpdate: null,
  applyOptimizerUpdate: (update) =>
    set((state) => ({
      optimizerRuns: {
        ...state.optimizerRuns,
        [update.run_id]: { ...state.optimizerRuns[update.run_id], ...update },
      },
      lastOptimizerUpdate: update,
    })),
  applyBotUpdate: (update) =>
    set((state) => ({
      botUpdates: {
        ...state.botUpdates,
        [update.bot_id]: update,
      },
      lastBotUpdate: update,
    })),
}))
