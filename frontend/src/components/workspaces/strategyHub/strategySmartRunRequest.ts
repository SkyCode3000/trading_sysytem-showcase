import type {
  GridOptimizeRequest,
  InputSchemaItem,
  ParamRangeOverride,
  ScriptResponse,
} from '../../../lib/api'
import { api } from '../../../lib/api'
import { DEFAULT_MODEL_ID } from '../../../features/aiChat/prompt'
import {
  applyAiGridFillSuggestion,
  buildAiGridFillMessages,
  buildAiGridFillTarget,
  parseAiGridFillJson,
} from '../../../features/gridOptimizer/aiGridFillModel'
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
} from '../../../features/gridOptimizer/optimizerConstants'
import { buildOptimizerOverrides } from '../../../features/gridOptimizer/inputOverrides'
import { inferOptimizerInputTitlesFromCode } from '../../../features/gridOptimizer/resultsInputLabels'
import {
  loadSymbolMarketStats,
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../../lib/marketMetadata'
import { useAppStore } from '../../../store/appStore'
import {
  buildSmartParamOverrides,
  optimizerInputsForAiGrid,
} from './strategySmartRunGrid'
import {
  DEEP_RUN_SYMBOL_LIMIT,
  DEEP_RUN_SYMBOL_PRIORITY,
  DEEP_RUN_TIMEFRAME_LIMIT,
  DEEP_RUN_TIMEFRAME_PRIORITY,
  MARKET_FIT_RUN_SYMBOL_LIMIT,
  MARKET_FIT_RUN_TIMEFRAME_LIMIT,
  MARKET_FIT_SYMBOL_PRIORITY,
  MARKET_FIT_TIMEFRAME_PRIORITY,
  adaptiveMaxEvals,
  adaptiveScoutEvals,
  lookbackForDepth,
  selectSupportedMarkets,
  topKForDepth,
  type SmartRunDepth,
} from './strategySmartRunPlanning'
import type { SmartRunCallbacks, SmartRunOptions } from './strategySmartRunTypes'

export type SmartOptimizerPlan = {
  gridDetails: string[]
  gridSource: 'ai' | 'local' | 'fixed'
  request: GridOptimizeRequest
  totalConfigs: number
}

const loadMarketUniverse = async (depth: SmartRunDepth) => {
  if (depth === 'smart') {
    return {
      symbols: peekCachedSymbols(),
      timeframes: peekCachedTimeframes(),
      rankedSymbols: [] as string[],
    }
  }

  const [symbols, timeframes, marketStats] = await Promise.all([
    loadSymbols().catch(() => peekCachedSymbols() ?? []),
    loadTimeframes().catch(() => peekCachedTimeframes() ?? []),
    depth === 'market_fit' ? loadSymbolMarketStats().catch(() => []) : Promise.resolve([]),
  ])
  return {
    symbols,
    timeframes,
    rankedSymbols: marketStats
      .filter((item) => typeof item.symbol === 'string' && item.symbol.trim().length > 0)
      .sort((left, right) => (right.quote_volume ?? 0) - (left.quote_volume ?? 0))
      .map((item) => item.symbol),
  }
}

const optimizerMarketScope = async (depth: SmartRunDepth) => {
  const state = useAppStore.getState()
  if (depth === 'smart') {
    return {
      symbols: [state.symbol],
      timeframes: [state.timeframe],
    }
  }

  const marketUniverse = await loadMarketUniverse(depth)
  const symbolPriority =
    depth === 'market_fit'
      ? [...MARKET_FIT_SYMBOL_PRIORITY, ...marketUniverse.rankedSymbols]
      : DEEP_RUN_SYMBOL_PRIORITY
  const timeframePriority =
    depth === 'market_fit' ? MARKET_FIT_TIMEFRAME_PRIORITY : DEEP_RUN_TIMEFRAME_PRIORITY

  return {
    symbols: selectSupportedMarkets({
      available: marketUniverse.symbols,
      current: state.symbol,
      fallback: DEFAULT_SYMBOLS,
      limit: depth === 'market_fit' ? MARKET_FIT_RUN_SYMBOL_LIMIT : DEEP_RUN_SYMBOL_LIMIT,
      preferCurrent: false,
      priority: symbolPriority,
    }),
    timeframes: selectSupportedMarkets({
      available: marketUniverse.timeframes,
      current: state.timeframe,
      fallback: DEFAULT_TIMEFRAMES,
      limit: depth === 'market_fit' ? MARKET_FIT_RUN_TIMEFRAME_LIMIT : DEEP_RUN_TIMEFRAME_LIMIT,
      preferCurrent: false,
      priority: timeframePriority,
    }),
  }
}

const buildOptimizerPlan = async ({
  script,
  gridDetails,
  gridSource,
  overrides,
  totalConfigs,
  depth,
}: {
  script: ScriptResponse
  gridDetails: string[]
  gridSource: SmartOptimizerPlan['gridSource']
  overrides: Record<string, ParamRangeOverride>
  totalConfigs: number
  depth: SmartRunDepth
}): Promise<SmartOptimizerPlan> => {
  const scope = await optimizerMarketScope(depth)
  const effectiveTotalConfigs = Math.max(1, totalConfigs)
  return {
    gridDetails: gridDetails.length > 0
      ? gridDetails
      : ['fixed inputs: no tunable strategy parameters detected'],
    gridSource,
    totalConfigs: effectiveTotalConfigs,
    request: {
      script_id: script.id,
      code: script.code,
      symbols: scope.symbols,
      timeframes: scope.timeframes,
      lookback: lookbackForDepth(depth),
      param_overrides: overrides,
      top_k: topKForDepth(depth),
      sort_by: 'total_return',
      execution_mode: 'cpu_adaptive',
      adaptive_max_evals: adaptiveMaxEvals(effectiveTotalConfigs, depth),
      adaptive_scout_evals: adaptiveScoutEvals(effectiveTotalConfigs, depth),
      adaptive_quality: 'auto',
    },
  }
}

const buildAiGridOptimizerPlan = async (
  script: ScriptResponse,
  inputs: InputSchemaItem[],
  inferredTitles: Map<string, string>,
  depth: Extract<SmartRunDepth, 'deep' | 'market_fit'>,
  callbacks: SmartRunCallbacks,
): Promise<SmartOptimizerPlan | null> => {
  const aiInputs = optimizerInputsForAiGrid(inputs, inferredTitles)
  if (aiInputs.length === 0) return null

  callbacks.onUpdate?.({
    stage: 'scan_prepare',
    label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
    message: depth === 'market_fit'
      ? 'Checking AI settings before building the market-fit grid...'
      : 'Checking AI settings before building the deep scan grid...',
    progress: 0.49,
  })

  const settings = await api.getAiSettings().catch(() => null)
  if (!(settings?.token_configured ?? settings?.openrouter_token)) {
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
      message: 'AI grid fill is not configured; using the safe local grid fallback...',
      detail: 'AI access is not configured in personal or project settings.',
      progress: 0.51,
    })
    return null
  }

  const scope = await optimizerMarketScope(depth)
  const target = buildAiGridFillTarget(scope)
  let conversationId: string | null = null
  try {
    const conversation = await api.createConversation()
    conversationId = conversation.id
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
      message: depth === 'market_fit'
        ? 'Generating a wider market-fit parameter grid with AI...'
        : 'Generating a budgeted deep parameter grid with AI...',
      detail: `${scope.symbols.join(', ')} / ${scope.timeframes.join(', ')} / target ${target.minInputCombinations}-${target.maxInputCombinations} input configs`,
      progress: 0.52,
    })

    const response = await api.aiChat({
      conversation_id: conversationId,
      model: settings.effective_model || settings.selected_model || DEFAULT_MODEL_ID,
      max_tokens: 1_000,
      messages: buildAiGridFillMessages({
        scriptName: script.name,
        inputSchema: aiInputs,
        scope: {
          symbols: scope.symbols,
          timeframes: scope.timeframes,
          rangeFrom: '',
          rangeTo: '',
          sortBy: 'total_return',
          topK: topKForDepth(depth),
        },
        target,
      }),
    })
    const aiResult = applyAiGridFillSuggestion(
      aiInputs,
      parseAiGridFillJson(response.message.content),
      target,
    )
    const prepared = buildOptimizerOverrides(aiInputs, aiResult.overrides)
    if (prepared.invalidReasons.length > 0 || prepared.enabled.length === 0) {
      callbacks.onUpdate?.({
        stage: 'scan_prepare',
        label: 'AI grid',
        message: 'AI grid needs manual cleanup; using the safe local grid fallback...',
        detail: prepared.invalidReasons.join(' ') || 'No enabled parameters returned.',
        progress: 0.53,
      })
      return null
    }

    const totalConfigs = Math.max(1, aiResult.inputCombinations * target.marketSlots)
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
      message: `AI grid ready: ${prepared.enabled.length} parameters, ${totalConfigs} configs.`,
      detail: aiResult.summary,
      progress: 0.54,
    })
    return await buildOptimizerPlan({
      script,
      depth,
      gridSource: 'ai',
      gridDetails: [
        aiResult.summary,
        ...prepared.enabled.map((item) => `${item.label}: ${item.count} point${item.count === 1 ? '' : 's'}`),
      ],
      overrides: prepared.overrides,
      totalConfigs,
    })
  } catch (error) {
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
      message: 'AI grid generation failed; using the safe local grid fallback...',
      detail: error instanceof Error ? error.message : 'AI grid failed',
      progress: 0.53,
    })
    return null
  } finally {
    if (conversationId) {
      api.deleteConversation(conversationId).catch(() => {})
    }
  }
}

export const buildSmartOptimizerRequest = async (
  script: ScriptResponse,
  options: SmartRunOptions = {},
  callbacks: SmartRunCallbacks = {},
): Promise<SmartOptimizerPlan | null> => {
  const depth = options.depth ?? 'smart'
  const extracted = await api.extractInputs(script.code)
  if (!extracted.is_strategy) return null

  const inferredTitles = inferOptimizerInputTitlesFromCode(script.code)
  if (depth === 'deep' || depth === 'market_fit') {
    const aiPlan = await buildAiGridOptimizerPlan(
      script,
      extracted.inputs,
      inferredTitles,
      depth,
      callbacks,
    )
    if (aiPlan) return aiPlan
  }

  const { gridDetails, overrides, totalConfigs } = buildSmartParamOverrides(
    extracted.inputs,
    inferredTitles,
  )
  const hasParamGrid = totalConfigs > 0

  return await buildOptimizerPlan({
    script,
    depth,
    gridSource: hasParamGrid ? 'local' : 'fixed',
    gridDetails: hasParamGrid
      ? gridDetails
      : ['fixed inputs: no tunable strategy parameters detected'],
    overrides: hasParamGrid ? overrides : {},
    totalConfigs: hasParamGrid ? totalConfigs : 1,
  })
}
