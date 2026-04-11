import { create } from 'zustand'
import type {
  GridResult,
  ScriptCompileArtifact,
  TradingViewCollectorSnapshot,
  TradingViewIgnoredAttempt,
  TradingViewImportedScript,
  TradingViewRunSnapshot,
} from '../lib/api'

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

export type ScriptCompileUpdate = {
  script_id: string
  script_name: string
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
  artifacts: ScriptCompileArtifact[]
}

type AppEventsState = {
  scriptCompiles: Record<string, ScriptCompileUpdate>
  lastScriptCompileUpdate: ScriptCompileUpdate | null
  optimizerRuns: Record<string, OptimizerRunUpdate>
  lastOptimizerUpdate: OptimizerRunUpdate | null
  botUpdates: Record<string, BotUpdate>
  lastBotUpdate: BotUpdate | null
  tradingviewCollector: TradingViewCollectorSnapshot | null
  lastTradingViewCollectorUpdate: TradingViewCollectorSnapshot | null
  tradingviewRun: TradingViewRunSnapshot | null
  lastTradingViewRunUpdate: TradingViewRunSnapshot | null
  lastTradingViewImportUpsert: {
    item: TradingViewImportedScript
    queued_compile: boolean
    outcome: string
  } | null
  lastTradingViewIgnoredAttemptUpsert: {
    item: TradingViewIgnoredAttempt
  } | null
  applyScriptCompileUpdate: (update: ScriptCompileUpdate) => void
  applyOptimizerUpdate: (update: OptimizerRunUpdate) => void
  applyBotUpdate: (update: BotUpdate) => void
  applyTradingViewCollectorUpdate: (snapshot: TradingViewCollectorSnapshot) => void
  applyTradingViewRunUpdate: (snapshot: TradingViewRunSnapshot) => void
  applyTradingViewImportUpsert: (update: {
    item: TradingViewImportedScript
    queued_compile: boolean
    outcome: string
  }) => void
  applyTradingViewIgnoredAttemptUpsert: (update: {
    item: TradingViewIgnoredAttempt
  }) => void
}

export const useAppEventsStore = create<AppEventsState>((set) => ({
  scriptCompiles: {},
  lastScriptCompileUpdate: null,
  optimizerRuns: {},
  lastOptimizerUpdate: null,
  botUpdates: {},
  lastBotUpdate: null,
  tradingviewCollector: null,
  lastTradingViewCollectorUpdate: null,
  tradingviewRun: null,
  lastTradingViewRunUpdate: null,
  lastTradingViewImportUpsert: null,
  lastTradingViewIgnoredAttemptUpsert: null,
  applyScriptCompileUpdate: (update) =>
    set((state) => ({
      scriptCompiles: {
        ...state.scriptCompiles,
        [update.script_id]: { ...state.scriptCompiles[update.script_id], ...update },
      },
      lastScriptCompileUpdate: update,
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
  applyTradingViewCollectorUpdate: (snapshot) =>
    set(() => ({
      tradingviewCollector: snapshot,
      lastTradingViewCollectorUpdate: snapshot,
    })),
  applyTradingViewRunUpdate: (snapshot) =>
    set(() => ({
      tradingviewRun: snapshot,
      lastTradingViewRunUpdate: snapshot,
    })),
  applyTradingViewImportUpsert: (update) =>
    set(() => ({
      lastTradingViewImportUpsert: update,
    })),
  applyTradingViewIgnoredAttemptUpsert: (update) =>
    set(() => ({
      lastTradingViewIgnoredAttemptUpsert: update,
    })),
}))
