import { useCallback } from 'react'
import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import { runBacktest } from '../../lib/backtestRunner'
import { loadScript, toScriptListItem } from '../../lib/scriptCatalog'
import type { SavedScript } from '../../store/appStore'
import { normalizeOptimizerResultInputs } from './resultInputNormalizer'

type BotDraft = {
  scriptId: string
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
}

type UseGridOptimizerResultActionsOptions = {
  selectedScript: { id: string } | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  setCurrentScript: (script: SavedScript | null) => void
  setCode: (code: string) => void
  setInputValues: (values: Record<string, unknown>) => void
  setSymbol: (symbol: string) => void
  setTimeframe: (timeframe: string) => void
  setBotDraft: (draft: BotDraft) => void
  onOpenStudio?: (scriptId?: string | null) => void
  onCreateBot?: () => void
}

export default function useGridOptimizerResultActions({
  selectedScript,
  activeRunRequest,
  activeRunInputSchema,
  setCurrentScript,
  setCode,
  setInputValues,
  setSymbol,
  setTimeframe,
  setBotDraft,
  onOpenStudio,
  onCreateBot,
}: UseGridOptimizerResultActionsOptions) {
  const handleOpenResultInStudio = useCallback(
    async (result: GridResult) => {
      const scriptId = activeRunRequest?.script_id ?? selectedScript?.id
      if (!scriptId) return
      const normalizedInputs = normalizeOptimizerResultInputs(result.inputs, activeRunInputSchema)
      const script = await loadScript(scriptId)
      setCurrentScript(toScriptListItem(script))
      setCode(script.code)
      setInputValues(normalizedInputs)
      setSymbol(result.symbol)
      setTimeframe(result.timeframe)
      void runBacktest({
        symbol: result.symbol,
        timeframe: result.timeframe,
        inputs: normalizedInputs,
        code: script.code,
        historyScope: 'loaded',
        range: activeRunRequest?.range,
      })
      onOpenStudio?.(script.id)
    },
    [
      activeRunInputSchema,
      activeRunRequest,
      onOpenStudio,
      selectedScript,
      setCode,
      setCurrentScript,
      setInputValues,
      setSymbol,
      setTimeframe,
    ],
  )

  const handleCreateBotFromResult = useCallback(
    (result: GridResult) => {
      const scriptId = activeRunRequest?.script_id ?? selectedScript?.id
      if (!scriptId) return
      const normalizedInputs = normalizeOptimizerResultInputs(result.inputs, activeRunInputSchema)
      setBotDraft({
        scriptId,
        symbol: result.symbol,
        timeframe: result.timeframe,
        inputs: normalizedInputs,
      })
      onCreateBot?.()
    },
    [activeRunInputSchema, activeRunRequest, onCreateBot, selectedScript, setBotDraft],
  )

  return {
    handleOpenResultInStudio,
    handleCreateBotFromResult,
  }
}
