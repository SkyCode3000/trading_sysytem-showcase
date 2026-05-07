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
import { useAppStore } from '../../../store/appStore'

type SmartRunUpdate = {
  message: string
  snapshot?: StrategyControlSnapshot
}

type SmartRunResult = {
  message: string
  snapshot: StrategyControlSnapshot
}

type SmartRunCallbacks = {
  onUpdate?: (update: SmartRunUpdate) => void
}

const ACTIVE_STATUSES = new Set(['pending', 'queued', 'running', 'canceling'])
const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'canceled'])
const SMART_RUN_POLL_MS = 1_200
const SMART_RUN_COMPILE_POLLS = 35
const SMART_RUN_OPTIMIZER_POLLS = 60
const SMART_RUN_MAX_CONFIGS = 180

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const isActiveStatus = (status?: string | null) =>
  Boolean(status && ACTIVE_STATUSES.has(status))

const isTerminalOptimizerRun = (run?: OptimizerRunDetailResponse | null) =>
  Boolean(run?.status && TERMINAL_RUN_STATUSES.has(run.status))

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
  return Math.floor((override.max - override.min) / override.step) + 1
}

const buildSmartParamOverrides = (inputs: InputSchemaItem[]) => {
  const overrides: Record<string, ParamRangeOverride> = {}
  let totalConfigs = 1

  for (const input of inputs) {
    if (Object.keys(overrides).length >= 3) break
    const override = numericOverrideForInput(input) ?? optionOverrideForInput(input)
    if (!override) continue

    const count = configCountForOverride(override)
    if (count <= 0 || totalConfigs * count > SMART_RUN_MAX_CONFIGS) continue
    overrides[input.id] = override
    totalConfigs *= count
  }

  return { overrides, totalConfigs: Object.keys(overrides).length > 0 ? totalConfigs : 0 }
}

const buildSmartOptimizerRequest = async (
  script: ScriptResponse,
): Promise<{ request: GridOptimizeRequest; totalConfigs: number } | null> => {
  const extracted = await api.extractInputs(script.code)
  if (!extracted.is_strategy) return null

  const { overrides, totalConfigs } = buildSmartParamOverrides(extracted.inputs)
  if (totalConfigs === 0) return null

  const state = useAppStore.getState()
  return {
    totalConfigs,
    request: {
      script_id: script.id,
      code: script.code,
      symbols: [state.symbol],
      timeframes: [state.timeframe],
      lookback: { amount: 180, unit: 'day' },
      param_overrides: overrides,
      top_k: 12,
      sort_by: 'total_return',
      execution_mode: 'cpu_adaptive',
      adaptive_max_evals: Math.min(Math.max(totalConfigs * 3, 48), SMART_RUN_MAX_CONFIGS),
      adaptive_scout_evals: Math.min(Math.max(totalConfigs, 24), 64),
      adaptive_quality: 'auto',
    },
  }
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
    callbacks.onUpdate?.({
      message: snapshot.compile.message ?? 'Compile is running...',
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
): Promise<OptimizerRunDetailResponse | null> => {
  let run: OptimizerRunDetailResponse | null = null
  for (let index = 0; index < SMART_RUN_OPTIMIZER_POLLS; index += 1) {
    run = await api.optimizerGet(runId)
    const progress =
      typeof run.progress === 'number' ? ` ${Math.round(run.progress * 100)}%` : ''
    callbacks.onUpdate?.({
      message: run.message ?? `Smart scan ${run.status}${progress}`,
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
  callbacks.onUpdate?.({ message: `Queueing ${action.replace('_', ' ')}...` })
  const response = await api.strategyControlAction(scriptId, { action })
  callbacks.onUpdate?.({
    message: response.action.reason,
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

export const runStrategySmartCheck = async (
  scriptId: string,
  callbacks: SmartRunCallbacks = {},
): Promise<SmartRunResult> => {
  callbacks.onUpdate?.({ message: 'Opening strategy...' })
  const script = await loadScript(scriptId)
  const state = useAppStore.getState()
  state.setCurrentScript(toScriptListItem(script))
  state.setCode(script.code)

  callbacks.onUpdate?.({ message: 'Checking saved compile...' })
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
        message: 'Compile is still running. Passport will update when it finishes.',
        snapshot,
      }
    }
  }

  callbacks.onUpdate?.({ message: 'Running baseline backtest...' })
  const baselineOk = await runBacktest({
    code: script.code,
    forceCompile: true,
    historyScope: 'loaded',
    silent: true,
  })
  if (!baselineOk) {
    throw new Error('Baseline backtest failed. Open Studio to inspect diagnostics.')
  }

  callbacks.onUpdate?.({ message: 'Refreshing passport...' })
  snapshot = await api.strategyControlStatus(scriptId)

  const activeRunId =
    snapshot.latest_optimizer_run && isActiveStatus(snapshot.latest_optimizer_run.status)
      ? snapshot.latest_optimizer_run.id
      : null
  if (activeRunId) {
    await waitForOptimizerRun(activeRunId, callbacks)
    snapshot = await api.strategyControlStatus(scriptId)
  } else if (
    snapshot.decision.state === 'needs_optimization' ||
    snapshot.decision.state === 'needs_health_scan' ||
    (!snapshot.latest_optimizer_run && !snapshot.latest_health)
  ) {
    callbacks.onUpdate?.({ message: 'Preparing smart scan...' })
    const smartRequest = await buildSmartOptimizerRequest(script)
    if (smartRequest) {
      callbacks.onUpdate?.({
        message: `Running small smart scan (${smartRequest.totalConfigs} configs)...`,
      })
      const run = await api.optimizerRun({
        ...smartRequest.request,
        name: `Smart check: ${script.name}`,
      })
      await waitForOptimizerRun(run.run_id, callbacks)
      snapshot = await api.strategyControlStatus(scriptId)
    }
  } else if (snapshot.decision.action === 'rescan') {
    snapshot = await maybeRunControlAction(scriptId, 'rescan', callbacks)
  }

  if (snapshot.decision.action === 'verify_exact') {
    snapshot = await maybeRunControlAction(scriptId, 'verify_exact', callbacks)
  }

  snapshot = await api.strategyControlStatus(scriptId)
  const message = finalSmartRunMessage(snapshot)
  callbacks.onUpdate?.({ message, snapshot })
  return { message, snapshot }
}
