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
  DEMO_SCAN_TOTAL_CONFIGS,
  buildDemoRunDetail,
  isGridOptimizerDemoModeEnabled,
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
        const runId = `gpu-fast-run-${Date.now()}`
        const startedAt = Date.now()
        const runName = `GPU Fast: ${runScript.name}`
        const runningSummary: OptimizerRunSummary = normalizeRunSummaryForDisplay({
          id: runId,
          name: runName,
          trigger_source: 'manual',
          schedule_id: null,
          status: 'running',
          stage: 'compiling_script',
          stage_progress: 0.18,
          stage_current: 1,
          stage_total: 3,
          message: 'Preparing million-config GPU Fast scan.',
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
          progress: 0.08,
          execution_time_ms: null,
          created_at: startedAt,
          queued_at: startedAt,
          started_at: startedAt,
          finished_at: null,
        })
        setActiveRunId(runId)
        setActiveRunRequest(runRequest)
        setActiveRunInputSchema(inputSchema)
        setRunStatus('running')
        setRunHistory((prev) => dedupeRunHistory([runningSummary, ...prev]))
        setIsRunModalOpen(false)

        void (async () => {
          await delay(700)
          setRunHistory((prev) =>
            dedupeRunHistory(
              prev.map((run) =>
                run.id === runId
                  ? normalizeRunSummaryForDisplay({
                      ...run,
                      stage: 'loading_market_data',
                      stage_progress: 0.6,
                      stage_current: 2,
                      message: 'Loading prepared market windows for 54 symbol/timeframe slots.',
                      processed_configs: 0,
                      progress: 0.24,
                    })
                  : run,
              ),
            ),
          )
          await delay(900)
          setRunHistory((prev) =>
            dedupeRunHistory(
              prev.map((run) =>
                run.id === runId
                  ? normalizeRunSummaryForDisplay({
                      ...run,
                      stage: 'gpu_scanning',
                      stage_progress: 0.84,
                      stage_current: 3,
                      message: 'Screening 1,020,600 prepared configs and exact-replaying the shortlist.',
                      processed_configs: 842_000,
                      progress: 0.82,
                    })
                  : run,
              ),
            ),
          )
          await delay(850)
          const detail = buildDemoRunDetail({
            inputSchema,
            request: runRequest,
            runId,
            runName,
            startedAt,
          })
          applyRunDetail(detail)
          setRunStatus('completed')
          setIsRunning(false)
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
