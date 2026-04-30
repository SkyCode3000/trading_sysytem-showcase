import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import { useAppEventsStore } from '../../store/appEventsStore'

type UseStrategyControlAutoChecksOptions = {
  scriptId?: string | null
  snapshot: StrategyControlSnapshot | null
  setSnapshot: (snapshot: StrategyControlSnapshot) => void
}

export type StrategyControlAutoCheckStage = {
  label: string
  detail: string
  progress?: number | null
}

const SAFE_CHECK_ACTIONS = new Set(['compile', 'optimize', 'rescan', 'verify_exact'])
const ACTIVE_COMPILE_STATUSES = new Set(['queued', 'running'])
const ACTIVE_SCAN_STATUSES = new Set(['queued', 'running', 'canceling'])
const MAX_AUTO_ACTIONS = 4
const MAX_POLL_ATTEMPTS = 90
const POLL_DELAY_MS = 4_000

const wait = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const normalizeProgress = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(1, value > 1 ? value / 100 : value))
    : null

const actionLabel = (action: string) => {
  switch (action) {
    case 'compile':
      return 'compile'
    case 'optimize':
      return 'scan'
    case 'rescan':
      return 'rescan'
    case 'verify_exact':
      return 'exact verification'
    default:
      return action.replace(/_/g, ' ')
  }
}

const isActiveCompile = (snapshot: StrategyControlSnapshot) =>
  ACTIVE_COMPILE_STATUSES.has(snapshot.compile.status)

const isActiveScan = (snapshot: StrategyControlSnapshot) =>
  ACTIVE_SCAN_STATUSES.has(snapshot.latest_optimizer_run?.status ?? '')

const scanProgressText = (snapshot: StrategyControlSnapshot) => {
  const run = snapshot.latest_optimizer_run
  if (!run) return 'scan'
  if (typeof run.progress === 'number' && Number.isFinite(run.progress)) {
    return `scan ${Math.round(run.progress * 100)}%`
  }
  if (
    typeof run.processed_configs === 'number' &&
    Number.isFinite(run.processed_configs) &&
    typeof run.total_configs === 'number' &&
    Number.isFinite(run.total_configs) &&
    run.total_configs > 0
  ) {
    return `scan ${run.processed_configs.toLocaleString()} / ${run.total_configs.toLocaleString()}`
  }
  return 'scan'
}

const compileStageFromSnapshot = (snapshot: StrategyControlSnapshot): StrategyControlAutoCheckStage => ({
  label: 'Compile',
  detail: snapshot.compile.message ?? snapshot.compile.stage ?? snapshot.compile.status,
  progress: null,
})

const scanStageFromSnapshot = (snapshot: StrategyControlSnapshot): StrategyControlAutoCheckStage => {
  const run = snapshot.latest_optimizer_run
  const executionMode = run?.request?.execution_mode
  return {
    label: executionMode ? `Scan / ${executionMode}` : 'Scan',
    detail: run?.status ?? 'running',
    progress: normalizeProgress(run?.progress),
  }
}

const canRunCheckAction = (snapshot: StrategyControlSnapshot, action: string) => {
  if (!SAFE_CHECK_ACTIONS.has(action)) return false
  if (action === 'optimize' || action === 'rescan') {
    return snapshot.schedules.length > 0 || Boolean(snapshot.latest_optimizer_run)
  }
  return true
}

const blockedNotice = (snapshot: StrategyControlSnapshot, action: string) => {
  if (action === 'optimize' || action === 'rescan') {
    return 'Scan plan needed. Create one Scan plan once, then Run checks can continue automatically.'
  }
  return snapshot.decision.reason
}

const doneNotice = (snapshot: StrategyControlSnapshot) => {
  const action = snapshot.decision.action
  if (action === 'monitor') return 'Checks are current. Strategy can stay under monitoring.'
  if (action === 'wait') return 'A background job is still active.'
  if (action === 'create_bot' || action === 'start_bot') {
    return 'Checks are ready. Bot launch remains a manual control decision.'
  }
  if (action === 'stop_bot') {
    return 'Checks are complete. Stop decision remains a bot-control action.'
  }
  return snapshot.decision.reason || 'Checks are complete.'
}

export default function useStrategyControlAutoChecks({
  scriptId,
  snapshot,
  setSnapshot,
}: UseStrategyControlAutoChecksOptions) {
  const runTokenRef = useRef(0)
  const [isAutoRunning, setIsAutoRunning] = useState(false)
  const [autoNotice, setAutoNotice] = useState<string | null>(null)
  const [autoError, setAutoError] = useState<string | null>(null)
  const [autoStage, setAutoStage] = useState<StrategyControlAutoCheckStage | null>(null)
  const latestRunId = snapshot?.latest_optimizer_run?.id ?? null
  const compileUpdate = useAppEventsStore((state) =>
    scriptId ? state.scriptCompiles[scriptId] : undefined,
  )
  const optimizerUpdate = useAppEventsStore((state) =>
    latestRunId ? state.optimizerRuns[latestRunId] : undefined,
  )

  const refreshSnapshot = useCallback(async () => {
    if (!scriptId) return null
    const next = await api.strategyControlStatus(scriptId)
    setSnapshot(next)
    return next
  }, [scriptId, setSnapshot])

  const waitForActiveJobs = useCallback(
    async (initial: StrategyControlSnapshot, token: number) => {
      let current = initial
      for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
        if (runTokenRef.current !== token) return current
        if (!isActiveCompile(current) && !isActiveScan(current)) return current

        if (isActiveCompile(current)) {
          setAutoNotice('Waiting for compile to finish...')
          setAutoStage(compileStageFromSnapshot(current))
        } else {
          setAutoNotice(`Waiting for ${scanProgressText(current)}...`)
          setAutoStage(scanStageFromSnapshot(current))
        }
        await wait(POLL_DELAY_MS)
        const refreshed = await refreshSnapshot()
        if (!refreshed) return current
        current = refreshed
      }
      throw new Error('Checks are still running. Refresh later or run checks again.')
    },
    [refreshSnapshot],
  )

  const stopAutoChecks = useCallback(() => {
    runTokenRef.current += 1
    setIsAutoRunning(false)
    setAutoNotice('Check run stopped.')
    setAutoStage({
      label: 'Stopped',
      detail: 'Check run stopped.',
      progress: null,
    })
  }, [])

  const runAutoChecks = useCallback(async () => {
    if (!scriptId) return
    const token = runTokenRef.current + 1
    runTokenRef.current = token
    setIsAutoRunning(true)
    setAutoNotice(null)
    setAutoError(null)
    setAutoStage({
      label: 'Preparing',
      detail: 'Loading strategy state.',
      progress: null,
    })

    try {
      let current = snapshot ?? (await refreshSnapshot())
      if (!current) return

      for (let step = 0; step < MAX_AUTO_ACTIONS; step += 1) {
        if (runTokenRef.current !== token) return
        current = await waitForActiveJobs(current, token)
        if (runTokenRef.current !== token) return

        const action = current.decision.action
        if (!SAFE_CHECK_ACTIONS.has(action)) {
          setAutoNotice(doneNotice(current))
          setAutoStage({
            label: 'Complete',
            detail: doneNotice(current),
            progress: 1,
          })
          return
        }
        if (!canRunCheckAction(current, action)) {
          setAutoNotice(blockedNotice(current, action))
          setAutoStage({
            label: 'Setup needed',
            detail: blockedNotice(current, action),
            progress: null,
          })
          return
        }

        setAutoNotice(`Running ${actionLabel(action)}...`)
        setAutoStage({
          label: actionLabel(action),
          detail: 'Queueing action.',
          progress: null,
        })
        const response = await api.strategyControlAction(scriptId, { action })
        setSnapshot(response.snapshot)
        current = response.snapshot

        if (response.action.outcome === 'failed' || response.action.outcome === 'rejected') {
          setAutoError(response.action.error ?? response.action.reason)
          setAutoStage({
            label: 'Action failed',
            detail: response.action.error ?? response.action.reason,
            progress: null,
          })
          return
        }
        setAutoNotice(response.action.reason)
      }

      setAutoNotice('Checks paused after the safety step limit. Refresh and run checks again if needed.')
      setAutoStage({
        label: 'Paused',
        detail: 'Safety step limit reached.',
        progress: null,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to run checks'
      setAutoError(message)
      setAutoStage({
        label: 'Error',
        detail: message,
        progress: null,
      })
    } finally {
      if (runTokenRef.current === token) {
        setIsAutoRunning(false)
      }
    }
  }, [refreshSnapshot, scriptId, setSnapshot, snapshot, waitForActiveJobs])

  useEffect(
    () => () => {
      runTokenRef.current += 1
    },
    [],
  )

  useEffect(() => {
    if (!isAutoRunning) return
    if (optimizerUpdate && ACTIVE_SCAN_STATUSES.has(optimizerUpdate.status)) {
      const progress = normalizeProgress(optimizerUpdate.stage_progress ?? optimizerUpdate.progress)
      const stage = optimizerUpdate.stage?.replace(/_/g, ' ') ?? 'Scan'
      const detail =
        optimizerUpdate.message ??
        (typeof optimizerUpdate.stage_current === 'number' &&
        typeof optimizerUpdate.stage_total === 'number' &&
        optimizerUpdate.stage_total > 0
          ? `${optimizerUpdate.stage_current.toLocaleString()} / ${optimizerUpdate.stage_total.toLocaleString()}`
          : optimizerUpdate.status)
      setAutoStage({
        label: stage,
        detail,
        progress,
      })
      return
    }
    if (compileUpdate && ACTIVE_COMPILE_STATUSES.has(compileUpdate.status)) {
      setAutoStage({
        label: 'Compile',
        detail: compileUpdate.message ?? compileUpdate.stage ?? compileUpdate.status,
        progress: normalizeProgress(compileUpdate.progress),
      })
    }
  }, [compileUpdate, isAutoRunning, optimizerUpdate])

  return {
    autoError,
    autoNotice,
    autoStage,
    isAutoRunning,
    runAutoChecks,
    stopAutoChecks,
  }
}
