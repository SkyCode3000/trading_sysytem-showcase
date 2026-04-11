import { useCallback } from 'react'
import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import { runBacktest } from '../../lib/backtestRunner'
import { loadScript, toScriptListItem } from '../../lib/strategyCatalog'
import type { SavedScript } from '../../store/appStore'
import { normalizeOptimizerResultInputs } from './resultInputNormalizer'

type BotDraft = {
  strategyId: string
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
}

type UseGridOptimizerResultActionsOptions = {
  selectedStrategy: { id: string } | null
  activeRunInputSchema: InputSchemaItem[]
  activeRunRange?: GridOptimizeRequest['range']
  setCurrentStrategy: (strategy: SavedScript | null) => void
  setCode: (code: string) => void
  setInputValues: (values: Record<string, unknown>) => void
  setSymbol: (symbol: string) => void
  setTimeframe: (timeframe: string) => void
  setBotDraft: (draft: BotDraft) => void
  onOpenStudio?: () => void
  onCreateBot?: () => void
}

export default function useGridOptimizerResultActions({
  selectedStrategy,
  activeRunInputSchema,
  activeRunRange,
  setCurrentStrategy,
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
      if (!selectedStrategy) return
      const normalizedInputs = normalizeOptimizerResultInputs(result.inputs, activeRunInputSchema)
      const script = await loadScript(selectedStrategy.id)
      setCurrentStrategy(toScriptListItem(script))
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
        range: activeRunRange,
      })
      onOpenStudio?.()
    },
    [
      activeRunInputSchema,
      activeRunRange,
      onOpenStudio,
      selectedStrategy,
      setCode,
      setCurrentStrategy,
      setInputValues,
      setSymbol,
      setTimeframe,
    ],
  )

  const handleCreateBotFromResult = useCallback(
    (result: GridResult) => {
      if (!selectedStrategy) return
      const normalizedInputs = normalizeOptimizerResultInputs(result.inputs, activeRunInputSchema)
      setBotDraft({
        strategyId: selectedStrategy.id,
        symbol: result.symbol,
        timeframe: result.timeframe,
        inputs: normalizedInputs,
      })
      onCreateBot?.()
    },
    [activeRunInputSchema, onCreateBot, selectedStrategy, setBotDraft],
  )

  return {
    handleOpenResultInStudio,
    handleCreateBotFromResult,
  }
}
