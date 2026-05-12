import { useCallback, useState } from 'react'
import type { InputSchemaItem } from '../../lib/api'
import { api } from '../../lib/api'
import { DEFAULT_MODEL_ID } from '../aiChat/prompt'
import type { ParamOverride } from './types'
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
  setError: (error: string | null) => void
  setShowParams: (value: boolean | ((prev: boolean) => boolean)) => void
  sortBy: string
  topK: number
}

export default function useGridOptimizerAiGridFill({
  inputSchema,
  rangeFrom,
  rangeTo,
  replaceParamOverrides,
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  setError,
  setShowParams,
  sortBy,
  topK,
}: UseGridOptimizerAiGridFillOptions) {
  const [isAiFillingGrid, setIsAiFillingGrid] = useState(false)
  const [aiGridFillSummary, setAiGridFillSummary] = useState<string | null>(null)

  const handleAiFillGrid = useCallback(async () => {
    if (!selectedScript) {
      setError('Select a saved strategy before using AI grid fill')
      return
    }
    if (inputSchema.length === 0) {
      setError('Load strategy inputs before using AI grid fill')
      return
    }

    setIsAiFillingGrid(true)
    setAiGridFillSummary(null)
    setError(null)
    let conversationId: string | null = null
    try {
      const settings = await api.getAiSettings()
      if (!settings.openrouter_token) {
        throw new Error('Configure an OpenRouter token in AI settings before using AI grid fill')
      }
      const conversation = await api.createConversation(`AI scan grid - ${selectedScript.name}`)
      conversationId = conversation.id
      const script = await api.getScript(selectedScript.id)
      const target = buildAiGridFillTarget({
        symbols: selectedSymbols,
        timeframes: selectedTimeframes,
      })
      const response = await api.aiChat({
        conversation_id: conversationId,
        model: settings.selected_model || DEFAULT_MODEL_ID,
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
      setError(error instanceof Error ? error.message : 'Failed to fill scan grid with AI')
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
    setError,
    setShowParams,
    sortBy,
    topK,
  ])

  return {
    aiGridFillSummary,
    handleAiFillGrid,
    isAiFillingGrid,
  }
}
