import type { Dispatch, SetStateAction } from 'react'
import { useCallback } from 'react'
import type {
  GridOptimizeRequest,
  InputSchemaItem,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
import {
  GRID_OPTIMIZER_SHOWCASE_RUN_PREFIX,
  DEMO_RUN_PHASE_DELAYS_MS,
  DEMO_SCAN_TOTAL_CONFIGS,
  buildDemoRunDetail,
  isGridOptimizerDemoModeEnabled,
  saveGridOptimizerLocalRunDetail,
} from './demoMode'
import {
  buildGridOptimizerRunRequest,
  buildOptimizerRunHistorySummary,
  validateGridOptimizerRunStart,
} from './gridOptimizerControllerModel'
import {
  dedupeRunHistory,
  normalizeRunSummaryForDisplay,
} from './runStatus'
import { startShowcaseGpuLoad } from './showcaseGpuLoad'
import type {
  OptimizerPreparedOverrides,
  OptimizerSpaceEstimate,
} from './types'

type ScriptSelection = {
  id: string
  name: string
}

type UseGridOptimizerRunLauncherOptions = {
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  execMode: OptimizerExecutionMode
  execModes: Array<{ value: OptimizerExecutionMode; disabled?: boolean }>
  inputSchema: InputSchemaItem[]
  applyRunDetail: (detail: OptimizerRunDetailResponse) => void
  optimizerSpaceEstimate: OptimizerSpaceEstimate
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  prepareRunLaunch: () => void
  rangeFrom: string
  rangeTo: string
  selectedScript: ScriptSelection | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  setActiveRunId: (runId: string) => void
  setActiveRunInputSchema: (inputSchema: InputSchemaItem[]) => void
  setActiveRunRequest: (request: GridOptimizeRequest) => void
  setError: (error: string | null) => void
  setIsRunModalOpen: Dispatch<SetStateAction<boolean>>
  setIsRunning: (isRunning: boolean) => void
  setRunHistory: Dispatch<SetStateAction<OptimizerRunSummary[]>>
  setRunStatus: (status: string) => void
  sortBy: string
  topK: number
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

export default function useGridOptimizerRunLauncher({
  adaptiveQuality,
  execMode,
  execModes,
  inputSchema,
  applyRunDetail,
  optimizerSpaceEstimate,
  preparedOptimizerOverrides,
  prepareRunLaunch,
  rangeFrom,
  rangeTo,
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  setActiveRunId,
  setActiveRunInputSchema,
  setActiveRunRequest,
  setError,
  setIsRunModalOpen,
  setIsRunning,
  setRunHistory,
  setRunStatus,
  sortBy,
  topK,
}: UseGridOptimizerRunLauncherOptions) {
  return useCallback(async () => {
    const validationError = validateGridOptimizerRunStart({
      selectedScript,
      selectedSymbols,
      selectedTimeframes,
      preparedOptimizerOverrides,
      optimizerSpaceEstimate,
    })
    if (validationError) {
      setError(validationError)
      return false
    }
    if (!selectedScript) return false
    const runScript = selectedScript
    setError(null)
    prepareRunLaunch()
    try {
      const script = await loadScript(runScript.id)
      const runRequest = buildGridOptimizerRunRequest({
        selectedScript: runScript,
        code: script.code,
        selectedSymbols,
        selectedTimeframes,
        rangeFrom,
        rangeTo,
        preparedOptimizerOverrides,
        topK,
        sortBy,
        adaptiveQuality,
        execMode,
        execModes,
      })
      if (isGridOptimizerDemoModeEnabled()) {
        const runId = `${GRID_OPTIMIZER_SHOWCASE_RUN_PREFIX}${Date.now()}`
        const startedAt = Date.now()
        const runName = `GPU Fast: ${runScript.name}`
        const runningSummary: OptimizerRunSummary = normalizeRunSummaryForDisplay({
          id: runId,
          name: runName,
          trigger_source: 'manual',
          schedule_id: null,
          status: 'running',
          stage: 'compiling_script',
          stage_progress: 0.16,
          stage_current: 1,
          stage_total: 5,
          message: 'Preparing script, inputs, and GPU execution plan.',
          request_summary: {
            symbols: runRequest.symbols,
            timeframes: runRequest.timeframes,
            range: runRequest.range ?? null,
            lookback: runRequest.lookback ?? null,
            execution_mode: runRequest.execution_mode ?? 'gpu_fast',
            sort_by: runRequest.sort_by ?? 'sharpe',
            top_k: runRequest.top_k ?? 20,
            param_count: preparedOptimizerOverrides.enabled.length,
          },
          result_summary: null,
          error: null,
          queue_position: null,
          eta_ms: null,
          total_configs: DEMO_SCAN_TOTAL_CONFIGS,
          processed_configs: 0,
          progress: 0.02,
          execution_time_ms: null,
          created_at: startedAt,
          queued_at: startedAt,
          started_at: startedAt,
          finished_at: null,
        })
        const updateShowcaseRun = (patch: Partial<OptimizerRunSummary>) => {
          setRunHistory((prev) =>
            dedupeRunHistory(
              prev.map((run) =>
                run.id === runId
                  ? normalizeRunSummaryForDisplay({
                      ...run,
                      ...patch,
                    })
                  : run,
              ),
            ),
          )
        }
        setActiveRunId(runId)
        setActiveRunRequest(runRequest)
        setActiveRunInputSchema(inputSchema)
        setRunStatus('running')
        setRunHistory((prev) => dedupeRunHistory([runningSummary, ...prev]))
        setIsRunModalOpen(false)

        void (async () => {
          let stopGpuLoad: (() => void) | null = null
          try {
            await delay(DEMO_RUN_PHASE_DELAYS_MS.prepare)
            updateShowcaseRun({
              stage: 'loading_market_data',
              stage_progress: 0.34,
              stage_current: 2,
              message: 'Loading 54 prepared symbol/timeframe market windows.',
              processed_configs: 0,
              progress: 0.05,
            })
            await delay(DEMO_RUN_PHASE_DELAYS_MS.marketData)
            stopGpuLoad = startShowcaseGpuLoad(
              DEMO_RUN_PHASE_DELAYS_MS.warmup +
                DEMO_RUN_PHASE_DELAYS_MS.gpuScan +
                DEMO_RUN_PHASE_DELAYS_MS.rerank +
                500,
            )
            updateShowcaseRun({
              stage: 'warming_up_gpu',
              stage_progress: 0.72,
              stage_current: 3,
              message: 'Validating buffers, kernels, and candidate grid layout.',
              processed_configs: 0,
              progress: 0.09,
            })
            await delay(DEMO_RUN_PHASE_DELAYS_MS.warmup)
            const gpuTicks = [
              {
                fraction: 0.12,
                processed: 112_000,
                stageProgress: 0.11,
                message: 'GPU batch 1 / 6 across 54 market slots.',
              },
              {
                fraction: 0.18,
                processed: 294_000,
                stageProgress: 0.30,
                message: 'GPU batch 2 / 6 across 54 market slots.',
              },
              {
                fraction: 0.14,
                processed: 431_000,
                stageProgress: 0.44,
                message: 'GPU batch 3 / 6 across 54 market slots.',
              },
              {
                fraction: 0.22,
                processed: 676_000,
                stageProgress: 0.67,
                message: 'GPU batch 4 / 6 across 54 market slots.',
              },
              {
                fraction: 0.16,
                processed: 821_000,
                stageProgress: 0.81,
                message: 'GPU batch 5 / 6 across 54 market slots.',
              },
              {
                fraction: 0.18,
                processed: 956_000,
                stageProgress: 0.94,
                message: 'GPU batch 6 / 6 across 54 market slots.',
              },
            ]
            for (const tick of gpuTicks) {
              await delay(Math.round(DEMO_RUN_PHASE_DELAYS_MS.gpuScan * tick.fraction))
              updateShowcaseRun({
                stage: 'gpu_scanning',
                stage_progress: tick.stageProgress,
                stage_current: 4,
                message: tick.message,
                processed_configs: tick.processed,
                progress: tick.processed / DEMO_SCAN_TOTAL_CONFIGS,
              })
            }
            updateShowcaseRun({
              stage: 'reranking_shortlist',
              stage_progress: 0.74,
              stage_current: 5,
              message: 'Exact-replaying top candidates and applying bot-readiness filters.',
              processed_configs: DEMO_SCAN_TOTAL_CONFIGS,
              progress: 0.98,
            })
            await delay(DEMO_RUN_PHASE_DELAYS_MS.rerank)
            const detail = buildDemoRunDetail({
              inputSchema,
              request: runRequest,
              runId,
              runName,
              startedAt,
            })
            saveGridOptimizerLocalRunDetail(detail)
            applyRunDetail(detail)
            setRunStatus('completed')
            setIsRunning(false)
          } finally {
            stopGpuLoad?.()
          }
        })()

        return true
      }
      const response = await api.optimizerRun({ name: runScript.name, ...runRequest })
      setActiveRunId(response.run_id)
      setActiveRunRequest(runRequest)
      setActiveRunInputSchema(inputSchema)
      setRunStatus(response.status)
      setRunHistory((prev) =>
        dedupeRunHistory([
          buildOptimizerRunHistorySummary({
            response,
            selectedScript: runScript,
            request: runRequest,
            enabledParamCount: preparedOptimizerOverrides.enabled.length,
          }),
          ...prev,
        ]),
      )
      setIsRunModalOpen(false)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed')
      setIsRunning(false)
      return false
    }
  }, [
    adaptiveQuality,
    applyRunDetail,
    execMode,
    execModes,
    inputSchema,
    optimizerSpaceEstimate,
    preparedOptimizerOverrides,
    prepareRunLaunch,
    rangeFrom,
    rangeTo,
    selectedScript,
    selectedSymbols,
    selectedTimeframes,
    setActiveRunId,
    setActiveRunInputSchema,
    setActiveRunRequest,
    setError,
    setIsRunModalOpen,
    setIsRunning,
    setRunHistory,
    setRunStatus,
    sortBy,
    topK,
  ])
}
