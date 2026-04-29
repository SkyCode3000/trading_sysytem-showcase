import type {
  BotResponse,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthSnapshotSummary,
  OptimizerSchedule,
} from '../../lib/api'

export type AutopilotRiskMode = 'conservative' | 'balanced' | 'opportunistic'
export type AutopilotDecision = 'ready_paper' | 'watch' | 'rejected'
export type AutopilotVerificationState = 'passed' | 'failed' | 'pending' | 'not_configured'

export interface AutopilotCandidate {
  snapshot: OptimizerHealthSnapshotSummary
  schedule: OptimizerSchedule | null
  policy: OptimizerHealthPolicySummary | null
  latestAction: OptimizerHealthPolicyActionSummary | null
  bot: BotResponse | null
  decision: AutopilotDecision
  verification: AutopilotVerificationState
  reasons: string[]
  priorityScore: number
}

export interface AutopilotSummary {
  ready: number
  watch: number
  rejected: number
  scheduled: number
  total: number
}

export interface BuildAutopilotCandidatesInput {
  snapshots: OptimizerHealthSnapshotSummary[]
  schedules: OptimizerSchedule[]
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
  bots: BotResponse[]
  riskMode: AutopilotRiskMode
}

interface AutopilotThresholds {
  readyHealth: number
  readyRegime: number
  maxDegradation: number
  maxFragility: number
  rejectHealth: number
  rejectRegime: number
  rejectDegradation: number
  rejectFragility: number
}

const decisionRank: Record<AutopilotDecision, number> = {
  ready_paper: 0,
  watch: 1,
  rejected: 2,
}

const thresholdsByRiskMode: Record<AutopilotRiskMode, AutopilotThresholds> = {
  conservative: {
    readyHealth: 0.78,
    readyRegime: 0.65,
    maxDegradation: 0.1,
    maxFragility: 0.16,
    rejectHealth: 0.45,
    rejectRegime: 0.45,
    rejectDegradation: 0.28,
    rejectFragility: 0.34,
  },
  balanced: {
    readyHealth: 0.72,
    readyRegime: 0.55,
    maxDegradation: 0.16,
    maxFragility: 0.22,
    rejectHealth: 0.45,
    rejectRegime: 0.45,
    rejectDegradation: 0.28,
    rejectFragility: 0.34,
  },
  opportunistic: {
    readyHealth: 0.64,
    readyRegime: 0.5,
    maxDegradation: 0.22,
    maxFragility: 0.28,
    rejectHealth: 0.4,
    rejectRegime: 0.4,
    rejectDegradation: 0.32,
    rejectFragility: 0.38,
  },
}

export function buildAutopilotCandidates({
  snapshots,
  schedules,
  policies,
  actions,
  bots,
  riskMode,
}: BuildAutopilotCandidatesInput): AutopilotCandidate[] {
  const latestSnapshots = selectLatestSnapshotsByScope(snapshots)
  const schedulesById = new Map(schedules.map((schedule) => [schedule.id, schedule]))
  const policiesByScheduleId = new Map(policies.map((policy) => [policy.schedule_id, policy]))
  const botsById = new Map(bots.map((bot) => [bot.id, bot]))
  const latestActionsByScheduleId = latestActionMap(actions, (action) => action.schedule_id)
  const latestActionsBySnapshotId = latestActionMap(actions, (action) => action.snapshot_id)

  return latestSnapshots
    .map((snapshot) => {
      const schedule =
        (snapshot.schedule_id ? schedulesById.get(snapshot.schedule_id) ?? null : null) ??
        matchSchedule(snapshot, schedules)
      const policy = schedule ? policiesByScheduleId.get(schedule.id) ?? null : null
      const latestAction = findRelevantAction(
        snapshot,
        schedule,
        latestActionsByScheduleId,
        latestActionsBySnapshotId,
      )
      const bot = policy?.bot_id ? botsById.get(policy.bot_id) ?? null : null
      const verification = getVerificationState(latestAction, policy)
      const evaluation = evaluateCandidate(snapshot, schedule, policy, verification, riskMode)

      return {
        snapshot,
        schedule,
        policy,
        latestAction,
        bot,
        verification,
        decision: evaluation.decision,
        reasons: evaluation.reasons,
        priorityScore: evaluation.priorityScore,
      }
    })
    .sort((left, right) => {
      const decisionDelta = decisionRank[left.decision] - decisionRank[right.decision]
      if (decisionDelta !== 0) return decisionDelta
      return right.priorityScore - left.priorityScore
    })
}

export function summarizeAutopilotCandidates(candidates: AutopilotCandidate[]): AutopilotSummary {
  return candidates.reduce(
    (summary, candidate) => {
      if (candidate.decision === 'ready_paper') summary.ready += 1
      else if (candidate.decision === 'watch') summary.watch += 1
      else summary.rejected += 1

      if (candidate.schedule) summary.scheduled += 1
      summary.total += 1
      return summary
    },
    { ready: 0, watch: 0, rejected: 0, scheduled: 0, total: 0 },
  )
}

function evaluateCandidate(
  snapshot: OptimizerHealthSnapshotSummary,
  schedule: OptimizerSchedule | null,
  policy: OptimizerHealthPolicySummary | null,
  verification: AutopilotVerificationState,
  riskMode: AutopilotRiskMode,
): Pick<AutopilotCandidate, 'decision' | 'reasons' | 'priorityScore'> {
  const thresholds = thresholdsByRiskMode[riskMode]
  const healthScore = finiteOr(snapshot.health_score, 0)
  const regimeScore = finiteOr(snapshot.regime_score, null)
  const degradationPenalty = finiteOr(snapshot.degradation_penalty, 0)
  const fragilityPenalty = finiteOr(snapshot.fragility_penalty, 0)
  const confidenceScore = finiteOr(snapshot.confidence_score, 0)
  const stabilityScore = finiteOr(snapshot.stability_score, 0)
  const monitorState = normalizeMonitorState(snapshot.monitor_state)
  const startThreshold = Math.max(thresholds.readyHealth, policy?.start_threshold ?? 0)
  const stopThreshold = policy?.stop_threshold ?? thresholds.rejectHealth
  const maxDegradation = Math.min(thresholds.maxDegradation, policy?.max_degradation ?? thresholds.maxDegradation)
  const minRegime = Math.max(thresholds.readyRegime, policy?.min_regime_score ?? 0)

  const hardReasons: string[] = []
  if (monitorState === 'disabled') hardReasons.push('Health monitor disabled this scope')
  if (healthScore <= stopThreshold) hardReasons.push(`Health score is below stop gate (${formatPct(stopThreshold)})`)
  if (degradationPenalty >= thresholds.rejectDegradation) hardReasons.push('Recent degradation is too high')
  if (fragilityPenalty >= thresholds.rejectFragility) hardReasons.push('Parameter surface is too fragile')
  if (regimeScore != null && regimeScore < thresholds.rejectRegime) hardReasons.push('Current market regime is a poor fit')
  if (verification === 'failed') hardReasons.push('Exact pre-start verification failed')

  const priorityScore = clamp01(
    healthScore * 0.5 +
      (regimeScore ?? 0.5) * 0.18 +
      confidenceScore * 0.14 +
      stabilityScore * 0.12 -
      degradationPenalty * 0.28 -
      fragilityPenalty * 0.2 +
      (verification === 'passed' ? 0.08 : verification === 'failed' ? -0.18 : 0),
  )

  if (hardReasons.length > 0) {
    return {
      decision: 'rejected',
      reasons: hardReasons,
      priorityScore,
    }
  }

  const watchReasons: string[] = []
  if (monitorState !== 'enabled') watchReasons.push('Health monitor has not fully enabled this scope')
  if (!schedule) watchReasons.push('No recurring guarded schedule yet')
  if (schedule && !schedule.enabled) watchReasons.push('Schedule is paused')
  if (!policy) watchReasons.push('No health policy attached to the schedule yet')
  if (policy && !policy.enabled) watchReasons.push('Health policy is disabled')
  if (policy && policy.action_mode !== 'auto_control') watchReasons.push('Policy is not in auto-control mode')
  if (policy?.action_mode === 'auto_control' && !policy.bot_id) watchReasons.push('No bot linked to auto-control policy')
  if (verification !== 'passed') watchReasons.push('Exact pre-start verification has not passed yet')
  if (healthScore < startThreshold) watchReasons.push(`Health score is below launch gate (${formatPct(startThreshold)})`)
  if (regimeScore == null) watchReasons.push('Market regime fit is unknown')
  else if (regimeScore < minRegime) watchReasons.push(`Market regime fit is below gate (${formatPct(minRegime)})`)
  if (degradationPenalty > maxDegradation) watchReasons.push('Recent degradation needs another rescan')
  if (fragilityPenalty > thresholds.maxFragility) watchReasons.push('Parameter surface needs a safer region')

  if (watchReasons.length > 0) {
    return {
      decision: 'watch',
      reasons: watchReasons,
      priorityScore,
    }
  }

  return {
    decision: 'ready_paper',
    reasons: ['Health, regime and exact verification are aligned'],
    priorityScore,
  }
}

function selectLatestSnapshotsByScope(
  snapshots: OptimizerHealthSnapshotSummary[],
): OptimizerHealthSnapshotSummary[] {
  const latestByScope = new Map<string, OptimizerHealthSnapshotSummary>()
  for (const snapshot of snapshots) {
    const current = latestByScope.get(snapshot.scope_key)
    if (!current || snapshot.created_at > current.created_at) {
      latestByScope.set(snapshot.scope_key, snapshot)
    }
  }
  return [...latestByScope.values()].sort((left, right) => right.created_at - left.created_at)
}

function matchSchedule(
  snapshot: OptimizerHealthSnapshotSummary,
  schedules: OptimizerSchedule[],
): OptimizerSchedule | null {
  if (!snapshot.script_id) return null
  return (
    schedules.find(
      (schedule) =>
        schedule.script_id === snapshot.script_id &&
        sameItems(schedule.request_summary.symbols, snapshot.symbols) &&
        sameItems(schedule.request_summary.timeframes, snapshot.timeframes) &&
        schedule.request_summary.sort_by === snapshot.sort_by,
    ) ?? null
  )
}

function latestActionMap(
  actions: OptimizerHealthPolicyActionSummary[],
  getKey: (action: OptimizerHealthPolicyActionSummary) => string | null | undefined,
): Map<string, OptimizerHealthPolicyActionSummary> {
  const latest = new Map<string, OptimizerHealthPolicyActionSummary>()
  for (const action of actions) {
    const key = getKey(action)
    if (!key) continue
    const current = latest.get(key)
    if (!current || action.created_at > current.created_at) {
      latest.set(key, action)
    }
  }
  return latest
}

function findRelevantAction(
  snapshot: OptimizerHealthSnapshotSummary,
  schedule: OptimizerSchedule | null,
  latestActionsByScheduleId: Map<string, OptimizerHealthPolicyActionSummary>,
  latestActionsBySnapshotId: Map<string, OptimizerHealthPolicyActionSummary>,
) {
  const snapshotAction = latestActionsBySnapshotId.get(snapshot.id)
  if (snapshotAction) return snapshotAction

  const scheduleAction = schedule ? latestActionsByScheduleId.get(schedule.id) : null
  if (scheduleAction && scheduleAction.created_at >= snapshot.created_at) {
    return scheduleAction
  }
  return null
}

function getVerificationState(
  action: OptimizerHealthPolicyActionSummary | null,
  policy: OptimizerHealthPolicySummary | null,
): AutopilotVerificationState {
  if (action?.action === 'verification_failed' || action?.action === 'verification_error') {
    return 'failed'
  }

  const reason = action?.reason.toLowerCase() ?? ''
  if (
    reason.includes('pre-start exact verification passed') ||
    (action?.action === 'start_bot' && policy?.pre_start_verification)
  ) {
    return 'passed'
  }

  if (policy?.pre_start_verification || policy?.action_mode === 'auto_control') {
    return 'pending'
  }

  return 'not_configured'
}

function normalizeMonitorState(value: string | null | undefined) {
  if (value === 'enabled' || value === 'reduced' || value === 'watchlist' || value === 'disabled') {
    return value
  }
  return 'watchlist'
}

function sameItems(left: string[], right: string[]) {
  if (left.length !== right.length) return false
  const rightItems = new Set(right)
  return left.every((item) => rightItems.has(item))
}

function finiteOr<T>(value: number | null | undefined, fallback: T): number | T {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value))
}

function formatPct(value: number) {
  return `${(value * 100).toFixed(0)}%`
}
