import type {
  GridOptimizeRequest,
  InputSchemaItem,
  OptimizerRunDetailResponse,
  ParamRangeOverride,
  ScriptResponse,
  StrategyControlSnapshot,
} from '../../../lib/api'
import { api } from '../../../lib/api'
import { runBacktest } from '../../../lib/backtestRunner'
import { loadScript, toScriptListItem } from '../../../lib/scriptCatalog'
import { useAppEventsStore, type OptimizerRunUpdate } from '../../../store/appEventsStore'
import { useAppStore } from '../../../store/appStore'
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
import {
  loadSymbolMarketStats,
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../../lib/marketMetadata'
import { inferOptimizerInputTitlesFromCode } from '../../../features/gridOptimizer/resultsInputLabels'
import {
  optimizerRunDetail,
  optimizerRunLabel,
  optimizerRunMessage,
  smartRunProgressFromOptimizer,
  type OptimizerProgressLike,
} from './strategySmartProgress'

export type SmartRunStage =
  | 'opening'
  | 'compile'
  | 'baseline'
  | 'passport'
  | 'scan_prepare'
  | 'scan_running'
  | 'verify_exact'
  | 'bot_draft'
  | 'done'
  | 'blocked'
  | 'error'

export type SmartRunStatus = 'running' | 'done' | 'error' | 'paused'

export type SmartRunUpdate = {
  status?: SmartRunStatus
  stage: SmartRunStage
  label: string
  message: string
  detail?: string
  marketFitAttempted?: boolean
  progress?: number
  runId?: string | null
  snapshot?: StrategyControlSnapshot
}

export type SmartRunResult = {
  status: SmartRunStatus
  message: string
  stage: SmartRunStage
  label: string
  detail?: string
  progress: number
  runId?: string | null
  snapshot: StrategyControlSnapshot
}

type SmartRunCallbacks = {
  onUpdate?: (update: SmartRunUpdate) => void
}

export type SmartRunDepth = 'smart' | 'deep' | 'market_fit'

type SmartRunOptions = {
  depth?: SmartRunDepth
  marketFitAttempted?: boolean
}

type SmartOptimizerPlan = {
  gridDetails: string[]
  gridSource: 'ai' | 'local' | 'fixed'
  request: GridOptimizeRequest
  totalConfigs: number
}

const ACTIVE_STATUSES = new Set(['pending', 'queued', 'running', 'canceling'])
const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'canceled'])
const SMART_RUN_POLL_MS = 1_200
const SMART_RUN_COMPILE_POLLS = 300
const SMART_RUN_OPTIMIZER_POLLS = 180
const DEEP_RUN_OPTIMIZER_POLLS = 360
const SMART_RUN_MAX_CONFIGS = 180
const SMART_RUN_GRID_PARAM_LIMIT = 3
const DEEP_RUN_MAX_EVALS = 600
const DEEP_RUN_SCOUT_EVALS = 160
const DEEP_RUN_TOP_K = 20
const DEEP_RUN_SYMBOL_LIMIT = 4
const DEEP_RUN_TIMEFRAME_LIMIT = 4
const DEEP_RUN_SYMBOL_PRIORITY = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']
const DEEP_RUN_TIMEFRAME_PRIORITY = ['5m', '15m', '1h', '4h']
const MARKET_FIT_RUN_MAX_EVALS = 1_200
const MARKET_FIT_RUN_SCOUT_EVALS = 300
const MARKET_FIT_RUN_SYMBOL_LIMIT = 12
const MARKET_FIT_RUN_TIMEFRAME_LIMIT = 6
const MARKET_FIT_RUN_TOP_K = 30
const MARKET_FIT_MIN_HEALTH_SCORE = 0.76
const MARKET_FIT_STRONG_HEALTH_SCORE = 0.86
const MARKET_FIT_MIN_MARKET_SLOTS = 24
const MARKET_FIT_SYMBOL_PRIORITY = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'DOTUSDT',
  'LTCUSDT',
  'MATICUSDT',
]
const MARKET_FIT_TIMEFRAME_PRIORITY = ['5m', '15m', '30m', '1h', '4h', '1d']
const SMART_GRID_UTILITY_LABEL_PATTERN =
  /\b(back\s*test|backtest|from|to|start|end|month|day|year|date|config)\b/i
const SMART_GRID_EXACT_UTILITY_LABELS = new Set(['from', 'to', 'month', 'day', 'year', 'date', 'config'])

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const isActiveStatus = (status?: string | null) =>
  Boolean(status && ACTIVE_STATUSES.has(status))

const isTerminalOptimizerRun = (run?: OptimizerProgressLike | null) =>
  Boolean(run?.status && TERMINAL_RUN_STATUSES.has(run.status))

const mergeLiveOptimizerUpdate = (run: OptimizerRunDetailResponse): OptimizerRunDetailResponse => {
  const update = useAppEventsStore.getState().optimizerRuns[run.id] as OptimizerRunUpdate | undefined
  if (!update) return run
  return {
    ...run,
    status: update.status ?? run.status,
    stage: update.stage ?? run.stage,
    stage_progress: update.stage_progress ?? run.stage_progress,
    stage_current: update.stage_current ?? run.stage_current,
    stage_total: update.stage_total ?? run.stage_total,
    message: update.message ?? run.message,
    processed_configs: update.processed_configs ?? run.processed_configs,
    total_configs: update.total_configs ?? run.total_configs,
    progress: update.progress ?? run.progress,
    queue_position: update.queue_position ?? run.queue_position,
    eta_ms: update.eta_ms ?? run.eta_ms,
  }
}

const toFiniteNumber = (value: unknown, fallback: number) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return fallback
}

const numericPlaces = (value: number) => {
  const text = String(value)
  const [, decimals = ''] = text.split('.')
  return Math.min(decimals.length, 6)
}

const roundForStep = (value: number, step: number) => {
  const places = Math.max(numericPlaces(value), numericPlaces(step))
  return Number(value.toFixed(Math.min(places, 6)))
}

const numericOverrideForInput = (input: InputSchemaItem): ParamRangeOverride | null => {
  const type = input.param_type.toLowerCase()
  if (!['int', 'integer', 'float', 'float64', 'number'].includes(type)) return null

  const base = toFiniteNumber(input.default_value, 1)
  const rawStep = toFiniteNumber(
    input.step,
    type === 'int' || type === 'integer' ? 1 : Math.max(Math.abs(base) * 0.1, 0.1),
  )
  const step = Math.max(Math.abs(rawStep), Number.EPSILON)
  const minLimit = typeof input.min === 'number' && Number.isFinite(input.min) ? input.min : null
  const maxLimit = typeof input.max === 'number' && Number.isFinite(input.max) ? input.max : null
  const min = roundForStep(Math.max(minLimit ?? Number.NEGATIVE_INFINITY, base - step), step)
  const max = roundForStep(Math.min(maxLimit ?? Number.POSITIVE_INFINITY, base + step), step)

  if (!Number.isFinite(min) || !Number.isFinite(max) || max < min) return null
  return { min, max, step }
}

const optionOverrideForInput = (input: InputSchemaItem): ParamRangeOverride | null => {
  const type = input.param_type.toLowerCase()
  if (type === 'bool' || type === 'boolean') {
    const defaultValue = input.default_value === false ? false : true
    return { options: [defaultValue, !defaultValue] }
  }

  const options = input.options?.filter(
    (option): option is string | number | boolean =>
      typeof option === 'string' || typeof option === 'number' || typeof option === 'boolean',
  )
  if (!options || options.length === 0 || options.length > 4) return null
  return { options }
}

const configCountForOverride = (override: ParamRangeOverride) => {
  if ('options' in override) return Math.max(1, override.options.length)
  if (override.step <= 0 || override.max < override.min) return 0
  return Math.floor((override.max - override.min) / override.step + 1e-9) + 1
}

const inputLabel = (input: InputSchemaItem, inferredTitles?: Map<string, string>) =>
  String(input.title ?? '').trim() || inferredTitles?.get(input.id)?.trim() || input.id

const formatOverrideDetail = (
  input: InputSchemaItem,
  override: ParamRangeOverride,
  inferredTitles?: Map<string, string>,
) => {
  const label = inputLabel(input, inferredTitles)
  if ('options' in override) {
    return `${label}: ${override.options.map(String).join(', ')}`
  }
  return `${label}: ${override.min}..${override.max} step ${override.step}`
}

const isSmartGridUtilityInput = (
  input: InputSchemaItem,
  inferredTitles?: Map<string, string>,
) => {
  const label = inputLabel(input, inferredTitles)
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!label) return false
  return SMART_GRID_EXACT_UTILITY_LABELS.has(label.toLowerCase()) ||
    SMART_GRID_UTILITY_LABEL_PATTERN.test(label)
}

const smartGridInputPriority = (override: ParamRangeOverride) => {
  if (!('options' in override)) return 0
  return override.options.every((option) => typeof option === 'boolean') ? 2 : 1
}

const dedupeNonEmpty = (values: string[]) =>
  values
    .map((value) => value.trim())
    .filter((value, index, all) => value.length > 0 && all.indexOf(value) === index)

const selectSupportedMarkets = ({
  available,
  current,
  fallback,
  limit,
  preferCurrent,
  priority,
}: {
  available?: string[] | null
  current: string
  fallback: string[]
  limit: number
  preferCurrent?: boolean
  priority: string[]
}) => {
  const supported = available && available.length > 0 ? new Set(available) : null
  const candidates = dedupeNonEmpty(
    preferCurrent === false
      ? [...priority, current, ...fallback]
      : [current, ...priority, ...fallback],
  )
  const selected = candidates
    .filter((value) => !supported || supported.has(value))
    .slice(0, limit)
  if (selected.length > 0) return selected
  return [current.trim() || fallback[0] || priority[0]]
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

export const buildSmartParamOverrides = (
  inputs: InputSchemaItem[],
  inferredTitles?: Map<string, string>,
) => {
  const candidates = inputs
    .map((input, index) => {
      if (isSmartGridUtilityInput(input, inferredTitles)) return null
      const override = numericOverrideForInput(input) ?? optionOverrideForInput(input)
      if (!override) return null
      const count = configCountForOverride(override)
      if (count <= 0) return null
      return {
        input,
        override,
        count,
        detail: formatOverrideDetail(input, override, inferredTitles),
        priority: smartGridInputPriority(override),
        index,
      }
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate))
    .sort((left, right) => left.priority - right.priority || left.index - right.index)
  const overrides: Record<string, ParamRangeOverride> = {}
  const gridDetails: string[] = []
  let totalConfigs = 1

  for (const candidate of candidates) {
    if (Object.keys(overrides).length >= SMART_RUN_GRID_PARAM_LIMIT) break
    const { count, detail, input, override } = candidate
    if (count <= 0 || totalConfigs * count > SMART_RUN_MAX_CONFIGS) continue
    overrides[input.id] = override
    gridDetails.push(detail)
    totalConfigs *= count
  }

  return { gridDetails, overrides, totalConfigs: Object.keys(overrides).length > 0 ? totalConfigs : 0 }
}

const optimizerInputsForAiGrid = (
  inputs: InputSchemaItem[],
  inferredTitles?: Map<string, string>,
) =>
  inputs
    .filter((input) => !isSmartGridUtilityInput(input, inferredTitles))
    .map((input) => ({
      ...input,
      title: inputLabel(input, inferredTitles),
    }))

const adaptiveMaxEvals = (totalConfigs: number, depth: SmartRunDepth) => {
  if (totalConfigs <= 1) return 1
  if (depth === 'market_fit') return Math.min(Math.max(totalConfigs, 240), MARKET_FIT_RUN_MAX_EVALS)
  if (depth === 'deep') return Math.min(Math.max(totalConfigs, 120), DEEP_RUN_MAX_EVALS)
  return Math.min(Math.max(totalConfigs * 3, 48), SMART_RUN_MAX_CONFIGS)
}

const adaptiveScoutEvals = (totalConfigs: number, depth: SmartRunDepth) => {
  if (totalConfigs <= 1) return 1
  if (depth === 'market_fit') {
    return Math.min(Math.max(Math.ceil(totalConfigs * 0.18), 80), MARKET_FIT_RUN_SCOUT_EVALS)
  }
  if (depth === 'deep') {
    return Math.min(Math.max(Math.ceil(totalConfigs * 0.2), 40), DEEP_RUN_SCOUT_EVALS)
  }
  return Math.min(Math.max(totalConfigs, 24), 64)
}

const lookbackForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return { amount: 540, unit: 'day' as const }
  if (depth === 'deep') return { amount: 365, unit: 'day' as const }
  return { amount: 180, unit: 'day' as const }
}

const topKForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return MARKET_FIT_RUN_TOP_K
  if (depth === 'deep') return DEEP_RUN_TOP_K
  return 12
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
  if (!settings?.openrouter_token) {
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: depth === 'market_fit' ? 'Market fit' : 'AI grid',
      message: 'AI grid fill is not configured; using the safe local grid fallback...',
      detail: 'OpenRouter token is missing in AI settings.',
      progress: 0.51,
    })
    return null
  }

  const scope = await optimizerMarketScope(depth)
  const target = buildAiGridFillTarget(scope)
  let conversationId: string | null = null
  try {
    const conversation = await api.createConversation(
      depth === 'market_fit'
        ? `AI market fit grid - ${script.name}`
        : `AI import scan grid - ${script.name}`,
    )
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
      model: settings.selected_model || DEFAULT_MODEL_ID,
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

const buildSmartOptimizerRequest = async (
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

const waitForCompile = async (
  scriptId: string,
  callbacks: SmartRunCallbacks,
): Promise<StrategyControlSnapshot> => {
  let snapshot = await api.strategyControlStatus(scriptId)
  for (let index = 0; index < SMART_RUN_COMPILE_POLLS; index += 1) {
    if (snapshot.compile.status === 'completed' || snapshot.compile.status === 'failed') {
      return snapshot
    }
    const compileProgress = Math.min(0.42, 0.18 + (index / SMART_RUN_COMPILE_POLLS) * 0.22)
    const detailParts = [
      snapshot.compile.status,
      snapshot.compile.stage,
      snapshot.compile.cuda_ready ? 'exact ready' : null,
      snapshot.compile.cuda_fast_ready ? 'fast ready' : null,
      `poll ${index + 1}/${SMART_RUN_COMPILE_POLLS}`,
    ].filter(Boolean)
    callbacks.onUpdate?.({
      stage: 'compile',
      label: 'Compile',
      message: snapshot.compile.message ?? 'Compile is running...',
      detail: detailParts.join(' / '),
      progress: compileProgress,
      snapshot,
    })
    await sleep(SMART_RUN_POLL_MS)
    snapshot = await api.strategyControlStatus(scriptId)
  }
  return snapshot
}

const waitForOptimizerRun = async (
  runId: string,
  callbacks: SmartRunCallbacks,
  pollLimit = SMART_RUN_OPTIMIZER_POLLS,
): Promise<OptimizerRunDetailResponse | null> => {
  let run: OptimizerRunDetailResponse | null = null
  for (let index = 0; index < pollLimit; index += 1) {
    run = mergeLiveOptimizerUpdate(await api.optimizerGet(runId))
    callbacks.onUpdate?.({
      stage: 'scan_running',
      label: optimizerRunLabel(run),
      message: optimizerRunMessage(run),
      detail: optimizerRunDetail(run),
      progress: smartRunProgressFromOptimizer(run),
      runId,
    })
    if (isTerminalOptimizerRun(run)) return run
    await sleep(SMART_RUN_POLL_MS)
  }
  return run
}

const maybeRunControlAction = async (
  scriptId: string,
  action: string,
  callbacks: SmartRunCallbacks,
) => {
  const isExact = action === 'verify_exact'
  const isRadar = action === 'enable_radar'
  const isBotDraft = action === 'create_bot'
  callbacks.onUpdate?.({
    stage: isExact ? 'verify_exact' : isBotDraft ? 'bot_draft' : 'scan_prepare',
    label: isExact ? 'Exact verify' : isRadar ? 'Opportunity radar' : isBotDraft ? 'Bot draft' : 'Control action',
    message: `Queueing ${action.replace('_', ' ')}...`,
    progress: isExact ? 0.9 : isBotDraft ? 0.94 : isRadar ? 0.5 : 0.52,
  })
  const response = await api.strategyControlAction(scriptId, { action })
  callbacks.onUpdate?.({
    stage: isExact ? 'verify_exact' : isBotDraft ? 'bot_draft' : 'scan_prepare',
    label: isExact ? 'Exact verify' : isRadar ? 'Opportunity radar' : isBotDraft ? 'Bot draft' : 'Control action',
    message: response.action.reason,
    detail: response.action.outcome,
    progress: isExact ? 0.92 : isBotDraft ? 0.97 : isRadar ? 0.56 : 0.55,
    runId: response.action.optimizer_run_id ?? null,
    snapshot: response.snapshot,
  })
  return response.snapshot
}

const finalSmartRunMessage = (snapshot: StrategyControlSnapshot) => {
  if (snapshot.decision.action === 'create_bot') {
    return 'Strategy checked. Paper bot draft is ready to create.'
  }
  if (snapshot.decision.action === 'start_bot') {
    return 'Strategy checked. Existing bot is ready to start.'
  }
  if (snapshot.decision.state === 'blocked') {
    return snapshot.decision.reason
  }
  if (snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)) {
    return 'Smart scan is running. Passport will update as results arrive.'
  }
  return snapshot.decision.reason || 'Strategy check completed.'
}

const needsScanFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.state === 'needs_optimization' ||
  snapshot.decision.state === 'needs_health_scan' ||
  snapshot.decision.action === 'enable_radar' ||
  snapshot.decision.action === 'optimize'

const needsExactFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.action === 'verify_exact'

const needsRescanFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.action === 'rescan'

const isSettledWatchlist = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.state === 'watchlist' &&
  snapshot.decision.action === 'rescan' &&
  snapshot.passport.metrics.exact_verified

const watchlistDetail = (snapshot: StrategyControlSnapshot) =>
  [
    snapshot.passport.metrics.exact_verified ? 'exact verified' : null,
    typeof snapshot.latest_health?.health_score === 'number'
      ? `health ${Math.round(snapshot.latest_health.health_score * 100)}%`
      : null,
    'forward shadow pending',
    'open Scan for a deeper rescan',
  ]
    .filter(Boolean)
    .join(' / ')

const pausedSmartRunResult = (
  snapshot: StrategyControlSnapshot,
  label: string,
  progress: number,
  detail?: string,
  stage: SmartRunStage = 'scan_prepare',
): SmartRunResult => ({
  status: 'paused',
  message: snapshot.decision.reason || label,
  stage,
  label,
  detail: detail ?? snapshot.decision.label,
  progress,
  snapshot,
})

const runningSmartRunResult = (
  snapshot: StrategyControlSnapshot,
  run?: OptimizerProgressLike | null,
): SmartRunResult => {
  const sourceRun = (run ?? snapshot.latest_optimizer_run) as OptimizerProgressLike | null
  return {
    status: 'running',
    message: optimizerRunMessage(sourceRun ?? { status: 'running' }),
    stage: 'scan_running',
    label: optimizerRunLabel(sourceRun),
    detail: sourceRun ? optimizerRunDetail(sourceRun) : undefined,
    progress: smartRunProgressFromOptimizer(sourceRun),
    runId: sourceRun?.id ?? sourceRun?.run_id ?? null,
    snapshot,
  }
}

const scanLabelForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return 'Market fit'
  if (depth === 'deep') return 'Deep scan'
  return 'Smart scan'
}

const scanNamePrefixForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return 'Market fit'
  if (depth === 'deep') return 'Deep import check'
  return 'Smart check'
}

const optimizerPollLimitForDepth = (depth: SmartRunDepth) =>
  depth === 'smart' ? SMART_RUN_OPTIMIZER_POLLS : DEEP_RUN_OPTIMIZER_POLLS

const optimizerPlanDetail = (plan: SmartOptimizerPlan) =>
  [
    `${plan.request.symbols.join(', ')} / ${plan.request.timeframes.join(', ')}`,
    `${plan.gridSource === 'ai' ? 'AI grid' : 'auto grid'} ${Object.keys(plan.request.param_overrides ?? {}).length} params`,
    `${plan.totalConfigs} configs`,
    plan.request.execution_mode,
    ...plan.gridDetails,
  ].join(' / ')

const runOptimizerPlanAndWait = async ({
  callbacks,
  depth,
  plan,
  script,
}: {
  callbacks: SmartRunCallbacks
  depth: SmartRunDepth
  plan: SmartOptimizerPlan
  script: ScriptResponse
}) => {
  const scanLabel = scanLabelForDepth(depth)
  callbacks.onUpdate?.({
    stage: 'scan_prepare',
    label: scanLabel,
    message: depth === 'market_fit'
      ? `Searching market fit (${plan.totalConfigs} configs)...`
      : depth === 'deep'
        ? `Running automatic deep scan (${plan.totalConfigs} configs)...`
        : `Running automatic smart grid (${plan.totalConfigs} configs)...`,
    detail: optimizerPlanDetail(plan),
    marketFitAttempted: depth === 'market_fit' ? true : undefined,
    progress: depth === 'market_fit' ? 0.76 : 0.54,
  })
  const run = await api.optimizerRun({
    ...plan.request,
    name: `${scanNamePrefixForDepth(depth)}: ${script.name}`,
  })
  callbacks.onUpdate?.({
    stage: 'scan_running',
    label: scanLabel,
    message: 'Optimizer run queued. Waiting for progress...',
    detail: `run ${run.run_id}`,
    marketFitAttempted: depth === 'market_fit' ? true : undefined,
    progress: depth === 'market_fit' ? 0.78 : 0.56,
    runId: run.run_id,
  })
  return await waitForOptimizerRun(
    run.run_id,
    callbacks,
    optimizerPollLimitForDepth(depth),
  )
}

const needsMarketFitFollowup = (
  snapshot: StrategyControlSnapshot,
  depth: SmartRunDepth,
  marketFitAttempted: boolean,
) => {
  if (depth !== 'deep' || marketFitAttempted) return false
  if (snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)) return false
  const health = snapshot.latest_health?.health_score
  const hasFiniteHealth = typeof health === 'number' && Number.isFinite(health)
  const request = snapshot.latest_optimizer_run?.request
  const marketSlots =
    request && request.symbols.length > 0 && request.timeframes.length > 0
      ? request.symbols.length * request.timeframes.length
      : 0
  const scopeIsStillCompact = marketSlots > 0 && marketSlots < MARKET_FIT_MIN_MARKET_SLOTS
  if (
    scopeIsStillCompact &&
    (!snapshot.passport.metrics.exact_verified ||
      !hasFiniteHealth ||
      health < MARKET_FIT_STRONG_HEALTH_SCORE)
  ) {
    return true
  }
  if (
    snapshot.decision.state === 'blocked' ||
    snapshot.decision.state === 'watchlist' ||
    snapshot.decision.state === 'needs_health_scan' ||
    snapshot.decision.state === 'needs_optimization'
  ) {
    return true
  }
  if (['verify_exact', 'rescan', 'optimize'].includes(snapshot.decision.action)) return true
  return hasFiniteHealth && health < MARKET_FIT_MIN_HEALTH_SCORE
}

export const runStrategySmartCheck = async (
  scriptId: string,
  callbacks: SmartRunCallbacks = {},
  options: SmartRunOptions = {},
): Promise<SmartRunResult> => {
  const depth = options.depth ?? 'deep'
  let marketFitAttempted = Boolean(options.marketFitAttempted)
  const scanLabel = scanLabelForDepth(depth)
  callbacks.onUpdate?.({
    stage: 'opening',
    label: 'Opening',
    message: 'Opening strategy and loading saved source...',
    progress: 0.05,
  })
  const script = await loadScript(scriptId)
  const state = useAppStore.getState()
  state.setCurrentScript(toScriptListItem(script))
  state.setCode(script.code)

  callbacks.onUpdate?.({
    stage: 'compile',
    label: 'Compile',
    message: 'Checking saved compile artifacts...',
    progress: 0.12,
  })
  let snapshot = await api.strategyControlStatus(scriptId)
  if (snapshot.compile.status === 'failed') {
    throw new Error(snapshot.compile.error ?? 'Saved compile failed.')
  }

  if (snapshot.compile.status !== 'completed') {
    if (!isActiveStatus(snapshot.compile.status)) {
      snapshot = await maybeRunControlAction(scriptId, 'compile', callbacks)
    }
    snapshot = await waitForCompile(scriptId, callbacks)
    if (snapshot.compile.status === 'failed') {
      throw new Error(snapshot.compile.error ?? 'Saved compile failed.')
    }
    if (snapshot.compile.status !== 'completed') {
      return {
        status: 'running',
        message: 'Compile is still running. Passport will update when it finishes.',
        stage: 'compile',
        label: 'Compile',
        detail: snapshot.compile.stage,
        progress: 0.42,
        snapshot,
      }
    }
  }

  if (isSettledWatchlist(snapshot)) {
    const result = pausedSmartRunResult(
      snapshot,
      'Watchlist',
      0.88,
      watchlistDetail(snapshot),
      'done',
    )
    callbacks.onUpdate?.(result)
    return result
  }

  const existingActiveRunId =
    snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
      ? snapshot.latest_optimizer_run.id
      : null

  if (existingActiveRunId) {
    callbacks.onUpdate?.({
      stage: 'scan_running',
      label: scanLabel,
      message: 'Reconnected to active optimizer run...',
      detail: `run ${existingActiveRunId}`,
      progress: 0.56,
      runId: existingActiveRunId,
    })
  } else {
    callbacks.onUpdate?.({
      stage: 'baseline',
      label: 'Baseline',
      message: 'Running baseline backtest on current market context...',
      detail: `${useAppStore.getState().symbol} / ${useAppStore.getState().timeframe}`,
      progress: 0.32,
    })
    const baselineOk = await runBacktest({
      code: script.code,
      forceCompile: true,
      historyScope: 'loaded',
      silent: true,
    })
    if (!baselineOk) {
      throw new Error('Baseline backtest failed. Open Studio to inspect diagnostics.')
    }
  }

  callbacks.onUpdate?.({
    stage: 'passport',
    label: 'Passport',
    message: 'Refreshing strategy passport and readiness state...',
    progress: 0.45,
  })
  snapshot = await api.strategyControlStatus(scriptId)

  const activeRunId =
    snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
      ? snapshot.latest_optimizer_run.id
      : null
  if (activeRunId) {
    const run = await waitForOptimizerRun(
      activeRunId,
      callbacks,
      optimizerPollLimitForDepth(depth),
    )
    snapshot = await api.strategyControlStatus(scriptId)
    if (run && !isTerminalOptimizerRun(run)) {
      return runningSmartRunResult(snapshot, run)
    }
  } else if (
    snapshot.decision.state === 'needs_optimization' ||
    snapshot.decision.state === 'needs_health_scan' ||
    (!snapshot.latest_optimizer_run && !snapshot.latest_health)
  ) {
    if (snapshot.decision.action === 'enable_radar') {
      marketFitAttempted = true
      snapshot = await maybeRunControlAction(scriptId, 'enable_radar', callbacks)
      const radarRunId =
        snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
          ? snapshot.latest_optimizer_run.id
          : null
      if (radarRunId) {
        const run = await waitForOptimizerRun(
          radarRunId,
          callbacks,
          optimizerPollLimitForDepth('market_fit'),
        )
        snapshot = await api.strategyControlStatus(scriptId)
        if (run && !isTerminalOptimizerRun(run)) {
          return runningSmartRunResult(snapshot, run)
        }
      }
    } else {
      callbacks.onUpdate?.({
        stage: 'scan_prepare',
        label: scanLabel,
        message: depth === 'deep'
          ? 'Extracting inputs and preparing the automatic deep scan grid...'
          : 'Extracting inputs and building a small safe grid...',
        progress: 0.5,
      })
      const smartRequest = await buildSmartOptimizerRequest(script, { depth }, callbacks)
      if (smartRequest) {
        const watchedRun = await runOptimizerPlanAndWait({
          callbacks,
          depth,
          plan: smartRequest,
          script,
        })
        snapshot = await api.strategyControlStatus(scriptId)
        if (watchedRun && !isTerminalOptimizerRun(watchedRun)) {
          return runningSmartRunResult(snapshot, watchedRun)
        }
      } else {
        callbacks.onUpdate?.({
          stage: 'scan_prepare',
          label: scanLabel,
          message: 'No safe optimizer grid was found automatically. Passport refreshed only.',
          detail: 'Open Scan to define parameter ranges manually.',
          progress: 0.72,
        })
      }
    }
  } else if (snapshot.decision.action === 'rescan') {
    snapshot = await maybeRunControlAction(scriptId, 'rescan', callbacks)
    const rescanRunId =
      snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
        ? snapshot.latest_optimizer_run.id
        : null
    if (rescanRunId) {
      const run = await waitForOptimizerRun(
        rescanRunId,
        callbacks,
        optimizerPollLimitForDepth(depth),
      )
      snapshot = await api.strategyControlStatus(scriptId)
      if (run && !isTerminalOptimizerRun(run)) {
        return runningSmartRunResult(snapshot, run)
      }
    }
  }

  if (needsMarketFitFollowup(snapshot, depth, marketFitAttempted)) {
    marketFitAttempted = true
    callbacks.onUpdate?.({
      stage: 'scan_prepare',
      label: 'Market fit',
      message: 'Initial passport needs a wider market-fit check before the final health decision...',
      detail: [
        snapshot.decision.reason,
        snapshot.latest_optimizer_run?.request
          ? `${snapshot.latest_optimizer_run.request.symbols.join(', ')} / ${snapshot.latest_optimizer_run.request.timeframes.join(', ')}`
          : null,
      ].filter(Boolean).join(' / '),
      marketFitAttempted: true,
      progress: 0.74,
      snapshot,
    })
    const marketFitRequest = await buildSmartOptimizerRequest(
      script,
      { depth: 'market_fit' },
      callbacks,
    )
    if (marketFitRequest) {
      const watchedMarketFitRun = await runOptimizerPlanAndWait({
        callbacks,
        depth: 'market_fit',
        plan: marketFitRequest,
        script,
      })
      snapshot = await api.strategyControlStatus(scriptId)
      if (watchedMarketFitRun && !isTerminalOptimizerRun(watchedMarketFitRun)) {
        return runningSmartRunResult(snapshot, watchedMarketFitRun)
      }
    } else {
      callbacks.onUpdate?.({
        stage: 'scan_prepare',
        label: 'Market fit',
        message: 'Market-fit grid could not be built automatically. Continuing with the current passport.',
        detail: 'Open Scan to define a wider symbol/timeframe grid manually.',
        marketFitAttempted: true,
        progress: 0.82,
        snapshot,
      })
    }
  }

  if (snapshot.decision.action === 'verify_exact') {
    snapshot = await maybeRunControlAction(scriptId, 'verify_exact', callbacks)
    const verifyRunId =
      snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
        ? snapshot.latest_optimizer_run.id
        : null
    if (verifyRunId) {
      const run = await waitForOptimizerRun(
        verifyRunId,
        callbacks,
        optimizerPollLimitForDepth(depth),
      )
      snapshot = await api.strategyControlStatus(scriptId)
      if (run && !isTerminalOptimizerRun(run)) {
        return runningSmartRunResult(snapshot, run)
      }
    }
  }

  snapshot = await api.strategyControlStatus(scriptId)
  if (snapshot.decision.action === 'create_bot' && snapshot.passport.metrics.exact_verified) {
    snapshot = await maybeRunControlAction(scriptId, 'create_bot', callbacks)
  }

  snapshot = await api.strategyControlStatus(scriptId)
  const activeFinalRun =
    snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
      ? snapshot.latest_optimizer_run
      : null
  if (!activeFinalRun && needsScanFollowup(snapshot)) {
    const result = pausedSmartRunResult(
      snapshot,
      'Scan needed',
      0.72,
      snapshot.decision.label,
      'scan_prepare',
    )
    callbacks.onUpdate?.(result)
    return result
  }
  if (!activeFinalRun && needsExactFollowup(snapshot)) {
    const result = pausedSmartRunResult(
      snapshot,
      'Exact check needed',
      0.86,
      snapshot.decision.label,
      'verify_exact',
    )
    callbacks.onUpdate?.(result)
    return result
  }
  if (!activeFinalRun && needsRescanFollowup(snapshot)) {
    const result = pausedSmartRunResult(
      snapshot,
      isSettledWatchlist(snapshot) ? 'Watchlist' : 'Rescan needed',
      isSettledWatchlist(snapshot) ? 0.88 : 0.78,
      isSettledWatchlist(snapshot) ? watchlistDetail(snapshot) : snapshot.decision.label,
      'done',
    )
    callbacks.onUpdate?.(result)
    return result
  }

  const message = finalSmartRunMessage(snapshot)
  const status: SmartRunStatus =
    activeFinalRun ? 'running' : 'done'
  const stage: SmartRunStage =
    status === 'running'
      ? 'scan_running'
      : snapshot.decision.state === 'blocked'
        ? 'blocked'
        : 'done'
  const label =
    status === 'running'
      ? optimizerRunLabel(activeFinalRun)
      : stage === 'blocked'
        ? 'Blocked'
        : 'Complete'
  const progress =
    status === 'running' ? smartRunProgressFromOptimizer(activeFinalRun) : 1
  callbacks.onUpdate?.({
    status,
    stage,
    label,
    message,
    detail: activeFinalRun ? optimizerRunDetail(activeFinalRun) : snapshot.decision.label,
    progress,
    snapshot,
  })
  return {
    status,
    message,
    stage,
    label,
    detail: activeFinalRun ? optimizerRunDetail(activeFinalRun) : snapshot.decision.label,
    progress,
    runId: activeFinalRun?.id ?? null,
    snapshot,
  }
}
