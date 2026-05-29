import { useCallback, useState } from 'react'
import { useI18n } from '../../i18n'
import type { InputSchemaItem, OptimizerExecutionMode } from '../../lib/api'
import { api } from '../../lib/api'
import { DEFAULT_MODEL_ID } from '../aiChat/prompt'
import type { ParamOverride } from './types'
import {
  DEMO_AI_FILL_DELAY_MS,
  DEMO_SCAN_SYMBOLS,
  DEMO_SCAN_TIMEFRAMES,
  buildDemoManualRange,
  buildDemoParamOverrides,
  isGridOptimizerDemoModeEnabled,
} from './demoMode'
import {
  applyAiGridFillSuggestion,
  buildAiGridFillMessages,
  buildAiGridFillTarget,
  parseAiGridFillJson,
} from './aiGridFillModel'

type UseGridOptimizerAiGridFillOptions = {
  inputSchema: InputSchemaItem[]
  rangeFrom: string
  rangeTo: string
  replaceParamOverrides: (next: Record<string, ParamOverride>) => void
  selectedScript: { id: string; name: string } | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  setExecMode: (value: OptimizerExecutionMode) => void
  setError: (error: string | null) => void
  setRangeFrom: (value: string) => void
  setRangeTo: (value: string) => void
  setShowParams: (value: boolean | ((prev: boolean) => boolean)) => void
  setSelectedSymbols: (symbols: string[]) => void
  setSelectedTimeframes: (timeframes: string[]) => void
  setSymbolDraft: (symbols: string[]) => void
  setSortBy: (sortBy: string) => void
  setTopK: (topK: number) => void
  sortBy: string
  topK: number
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

export default function useGridOptimizerAiGridFill({
  inputSchema,
  rangeFrom,
  rangeTo,
  replaceParamOverrides,
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  setExecMode,
  setError,
  setRangeFrom,
  setRangeTo,
  setShowParams,
  setSelectedSymbols,
  setSelectedTimeframes,
  setSymbolDraft,
  setSortBy,
  setTopK,
  sortBy,
  topK,
}: UseGridOptimizerAiGridFillOptions) {
  const { t } = useI18n()
  const [isAiFillingGrid, setIsAiFillingGrid] = useState(false)
  const [aiGridFillSummary, setAiGridFillSummary] = useState<string | null>(null)

  const handleAiFillGrid = useCallback(async () => {
    if (!selectedScript) {
      setError(t('scan.aiFill.error.selectStrategy'))
      return
    }
    if (inputSchema.length === 0) {
      setError(t('scan.aiFill.error.loadInputs'))
      return
    }

    setIsAiFillingGrid(true)
    setAiGridFillSummary(null)
    setError(null)
    let conversationId: string | null = null
    try {
      if (isGridOptimizerDemoModeEnabled()) {
        await delay(DEMO_AI_FILL_DELAY_MS)
        const demo = buildDemoParamOverrides(inputSchema)
        const range = buildDemoManualRange()
        replaceParamOverrides(demo.overrides)
        setSelectedSymbols(DEMO_SCAN_SYMBOLS)
        setSymbolDraft(DEMO_SCAN_SYMBOLS)
        setSelectedTimeframes(DEMO_SCAN_TIMEFRAMES)
        setRangeFrom(range.from)
        setRangeTo(range.to)
        setExecMode('gpu_fast')
        setSortBy('sharpe')
        setTopK(30)
        setShowParams(true)
        setAiGridFillSummary(demo.summary)
        return
      }

      const settings = await api.getAiSettings()
      if (!(settings.token_configured ?? settings.openrouter_token)) {
        throw new Error('Configure AI access in settings before using AI grid fill')
      }
      const conversation = await api.createConversation()
      conversationId = conversation.id
      const script = await api.getScript(selectedScript.id)
      const target = buildAiGridFillTarget({
        symbols: selectedSymbols,
        timeframes: selectedTimeframes,
      })
      const response = await api.aiChat({
        conversation_id: conversationId,
        model: settings.effective_model || settings.selected_model || DEFAULT_MODEL_ID,
        max_tokens: 1_000,
        messages: buildAiGridFillMessages({
          scriptName: script.name || selectedScript.name,
          scriptCode: script.code,
          inputSchema,
          scope: {
            symbols: selectedSymbols,
            timeframes: selectedTimeframes,
            rangeFrom,
            rangeTo,
            sortBy,
            topK,
          },
          target,
        }),
      })
      let parsed: unknown
      try {
        parsed = parseAiGridFillJson(response.message.content)
      } catch {
        parsed = {
          summary: 'AI returned malformed JSON, so a safe local grid was generated from strategy inputs.',
          params: [],
        }
      }
      const result = applyAiGridFillSuggestion(inputSchema, parsed, target)
      replaceParamOverrides(result.overrides)
      setShowParams(true)
      setAiGridFillSummary(result.summary)
    } catch (error) {
      setError(error instanceof Error ? error.message : t('scan.aiFill.error.failed'))
    } finally {
      if (conversationId) {
        api.deleteConversation(conversationId).catch(() => {})
      }
      setIsAiFillingGrid(false)
    }
  }, [
    inputSchema,
    rangeFrom,
    rangeTo,
    replaceParamOverrides,
    selectedScript,
    selectedSymbols,
    selectedTimeframes,
    setExecMode,
    setError,
    setRangeFrom,
    setRangeTo,
    setShowParams,
    setSelectedSymbols,
    setSelectedTimeframes,
    setSortBy,
    setSymbolDraft,
    setTopK,
    sortBy,
    topK,
    t,
  ])

  return {
    aiGridFillSummary,
    handleAiFillGrid,
    isAiFillingGrid,
  }
}
