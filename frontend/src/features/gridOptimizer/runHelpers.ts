import type { OptimizerRunSummary } from '../../lib/api'

export const buildActiveScheduleRunById = (runs: OptimizerRunSummary[]) => {
  const next = new Map<string, OptimizerRunSummary>()
  const ordered = [...runs].sort((lhs, rhs) => {
    const lhsTs = lhs.started_at ?? lhs.queued_at ?? lhs.created_at
    const rhsTs = rhs.started_at ?? rhs.queued_at ?? rhs.created_at
    return rhsTs - lhsTs
  })

  for (const run of ordered) {
    if (!run.schedule_id) continue
    if (run.status !== 'queued' && run.status !== 'running' && run.status !== 'canceling') {
      continue
    }
    if (!next.has(run.schedule_id)) {
      next.set(run.schedule_id, run)
    }
  }

  return next
}
