import { api } from '../../../lib/api'
import { runBacktest } from '../../../lib/backtestRunner'
import { loadScript, toScriptListItem } from '../../../lib/scriptCatalog'
import { useAppStore } from '../../../store/appStore'
import {
  optimizerRunDetail,
  optimizerRunLabel,
  smartRunProgressFromOptimizer,
} from './strategySmartProgress'
import {
  isTerminalOptimizerRun,
  maybeRunControlAction,
  optimizerPollLimitForDepth,
  runOptimizerPlanAndWait,
  waitForCompile,
  waitForOptimizerRun,
} from './strategySmartRunExecution'
import {
  activeOptimizerRunFromSnapshot,
  activeOptimizerRunIdFromSnapshot,
  marketFitFollowupDetail,
  needsMarketFitFollowup,
  isActiveOptimizerStatus,
} from './strategySmartRunFlow'
import { buildSmartOptimizerRequest } from './strategySmartRunRequest'
import {
  finalSmartRunMessage,
  isSettledWatchlist,
  needsExactFollowup,
  needsRescanFollowup,
  needsScanFollowup,
  pausedSmartRunResult,
  runningSmartRunResult,
  scanLabelForDepth,
  watchlistDetail,
} from './strategySmartRunResult'
import type {
  SmartRunCallbacks,
  SmartRunOptions,
  SmartRunResult,
  SmartRunStage,
  SmartRunStatus,
} from './strategySmartRunTypes'

export type { SmartRunDepth } from './strategySmartRunPlanning'
export type {
  SmartRunResult,
  SmartRunStage,
  SmartRunStatus,
  SmartRunUpdate,
} from './strategySmartRunTypes'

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
    if (!isActiveOptimizerStatus(snapshot.compile.status)) {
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
    activeOptimizerRunIdFromSnapshot(snapshot)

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
    activeOptimizerRunIdFromSnapshot(snapshot)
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
        activeOptimizerRunIdFromSnapshot(snapshot)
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
      activeOptimizerRunIdFromSnapshot(snapshot)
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
      detail: marketFitFollowupDetail(snapshot),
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
      activeOptimizerRunIdFromSnapshot(snapshot)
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
  const activeFinalRun = activeOptimizerRunFromSnapshot(snapshot)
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
