import type { Dispatch, SetStateAction } from 'react'
import { useCallback } from 'react'
import type {
  GridOptimizeRequest,
  InputSchemaItem,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRunSummary,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
import {
  buildGridOptimizerRunRequest,
  buildOptimizerRunHistorySummary,
  validateGridOptimizerRunStart,
} from './gridOptimizerControllerModel'
import { dedupeRunHistory } from './runStatus'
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
