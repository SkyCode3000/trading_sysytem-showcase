import type {
  OptimizerRunDetailResponse,
  ScriptResponse,
  StrategyControlSnapshot,
} from '../../../lib/api'
import { api } from '../../../lib/api'
import { useAppEventsStore, type OptimizerRunUpdate } from '../../../store/appEventsStore'
import type { SmartRunDepth } from './strategySmartRunPlanning'
import type { SmartOptimizerPlan } from './strategySmartRunRequest'
import {
  optimizerPlanDetail,
  scanLabelForDepth,
  scanNamePrefixForDepth,
} from './strategySmartRunResult'
import {
  optimizerRunDetail,
  optimizerRunLabel,
  optimizerRunMessage,
  smartRunProgressFromOptimizer,
  type OptimizerProgressLike,
} from './strategySmartProgress'
import type { SmartRunCallbacks } from './strategySmartRunTypes'

const ACTIVE_STATUSES = new Set(['pending', 'queued', 'running', 'canceling'])
const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'canceled'])
const SMART_RUN_POLL_MS = 1_200
const SMART_RUN_COMPILE_POLLS = 300
const SMART_RUN_OPTIMIZER_POLLS = 180
const DEEP_RUN_OPTIMIZER_POLLS = 360

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

export const isActiveStatus = (status?: string | null) =>
  Boolean(status && ACTIVE_STATUSES.has(status))

export const isTerminalOptimizerRun = (run?: OptimizerProgressLike | null) =>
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

export const waitForCompile = async (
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

export const waitForOptimizerRun = async (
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

export const maybeRunControlAction = async (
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

export const optimizerPollLimitForDepth = (depth: SmartRunDepth) =>
  depth === 'smart' ? SMART_RUN_OPTIMIZER_POLLS : DEEP_RUN_OPTIMIZER_POLLS

export const runOptimizerPlanAndWait = async ({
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
