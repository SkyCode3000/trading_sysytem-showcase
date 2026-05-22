import type { Dispatch, SetStateAction } from 'react'
import { useCallback } from 'react'
import { useI18n } from '../../i18n'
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
import {
  buildShowcaseRunningSummary,
  runGridOptimizerShowcaseSequence,
} from './gridOptimizerShowcaseRun'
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
  const { t } = useI18n()

  return useCallback(async () => {
    const validationError = validateGridOptimizerRunStart({
      selectedScript,
      selectedSymbols,
      selectedTimeframes,
      preparedOptimizerOverrides,
      optimizerSpaceEstimate,
      t,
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
        const runningSummary = buildShowcaseRunningSummary({
          preparedOptimizerOverrides,
          runId,
          runName,
          runRequest,
          startedAt,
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

        void runGridOptimizerShowcaseSequence({
          applyRunDetail,
          inputSchema,
          request: runRequest,
          runId,
          runName,
          setIsRunning,
          setRunStatus,
          startedAt,
          topK,
          updateRun: updateShowcaseRun,
        })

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
      setError(err instanceof Error ? err.message : t('scan.validation.runFailed'))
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
    t,
    topK,
  ])
}
