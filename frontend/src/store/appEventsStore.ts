import { create } from 'zustand'
import type { GridResult, StrategyCompileArtifact } from '../lib/api'

export type OptimizerRunUpdate = {
  run_id: string
  trigger_source?: string | null
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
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
  partial_results?: GridResult[] | null
}

export type BotUpdate = {
  bot_id: string
  status: string
  stats: Record<string, unknown> | null
  updated_at: number
}

export type StrategyCompileUpdate = {
  strategy_id: string
  strategy_name: string
  version: number
  job_id: string
  status: string
  stage: string
  progress?: number | null
  message?: string | null
  ir_id?: string | null
  cuda_ready: boolean
  cuda_fast_ready: boolean
  cuda_supported?: boolean | null
  cuda_reason?: string | null
  cuda_fast_reason?: string | null
  error?: string | null
  created_at: number
  updated_at: number
  started_at?: number | null
  finished_at?: number | null
  artifacts: StrategyCompileArtifact[]
}

type AppEventsState = {
  strategyCompiles: Record<string, StrategyCompileUpdate>
  lastStrategyCompileUpdate: StrategyCompileUpdate | null
  optimizerRuns: Record<string, OptimizerRunUpdate>
  lastOptimizerUpdate: OptimizerRunUpdate | null
  botUpdates: Record<string, BotUpdate>
  lastBotUpdate: BotUpdate | null
  applyStrategyCompileUpdate: (update: StrategyCompileUpdate) => void
  applyOptimizerUpdate: (update: OptimizerRunUpdate) => void
  applyBotUpdate: (update: BotUpdate) => void
}

export const useAppEventsStore = create<AppEventsState>((set) => ({
  strategyCompiles: {},
  lastStrategyCompileUpdate: null,
  optimizerRuns: {},
  lastOptimizerUpdate: null,
  botUpdates: {},
  lastBotUpdate: null,
  applyStrategyCompileUpdate: (update) =>
    set((state) => ({
      strategyCompiles: {
        ...state.strategyCompiles,
        [update.strategy_id]: { ...state.strategyCompiles[update.strategy_id], ...update },
      },
      lastStrategyCompileUpdate: update,
    })),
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
