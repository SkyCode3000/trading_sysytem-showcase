import { Binary, CalendarRange, Cpu, FileCode2, Hash, ListChecks, RotateCcw } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { UserActionEvent } from '../../../lib/apiTypes'
import { buildOptimizerAuditDetails, type OptimizerAuditParameter } from './optimizerAuditEventModel'

export default function OptimizerAuditEventDetails({ event }: { event: UserActionEvent }) {
  const details = buildOptimizerAuditDetails(event)
  if (!details) return null
  const codeLabel =
    details.codeHash && details.codeLength !== undefined
      ? `${details.codeHash.slice(0, 12)} / ${details.codeLength} chars`
      : details.codeHash
        ? details.codeHash.slice(0, 12)
        : undefined

  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="font-semibold text-foreground">{details.actionLabel}</span>
        {details.name ? (
          <span className="min-w-0 max-w-full truncate text-muted-foreground">{details.name}</span>
        ) : null}
        {details.triggerSource ? <span className="text-muted-foreground">{details.triggerSource}</span> : null}
        {details.resumeFromCheckpoint ? (
          <span className="inline-flex items-center gap-1 text-primary">
            <RotateCcw size={12} />
            checkpoint
          </span>
        ) : null}
      </div>

      <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
        <AuditFact icon={FileCode2} label="Script" value={details.scriptId ?? 'n/a'} />
        <AuditFact icon={ListChecks} label="Symbols" value={details.symbolsLabel} />
        <AuditFact icon={CalendarRange} label="Range" value={details.rangeLabel} />
        <AuditFact icon={Binary} label="Timeframes" value={details.timeframesLabel} />
        <AuditFact icon={Cpu} label="Mode" value={details.executionMode ?? 'n/a'} />
        <AuditFact
          icon={Hash}
          label="Ranking"
          value={`${details.sortBy ?? 'n/a'}${details.topK !== undefined ? ` / top ${details.topK}` : ''}`}
        />
      </div>

      {details.statusBefore || details.sourceRunId || details.runId || codeLabel ? (
        <div className="mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
          {details.runId ? <CompactLine label="Run" value={details.runId} /> : null}
          {details.sourceRunId ? <CompactLine label="Source run" value={details.sourceRunId} /> : null}
          {details.statusBefore ? <CompactLine label="Previous status" value={details.statusBefore} /> : null}
          {codeLabel ? <CompactLine label="Code hash" value={codeLabel} /> : null}
        </div>
      ) : null}

      {details.parameterTotal > 0 ? (
        <AuditRows
          label={`Parameters (${details.parameterTotal})`}
          rows={details.parameters}
          emptyLabel="No parameter values"
        />
      ) : null}
      {details.adaptive.length > 0 ? <AuditRows label="Adaptive optimizer" rows={details.adaptive} /> : null}
    </div>
  )
}

function AuditFact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="min-w-0 border-l border-border/60 pl-3">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
        <Icon size={12} />
        <span>{label}</span>
      </div>
      <div className="mt-1 truncate text-xs font-medium text-foreground" title={value}>
        {value}
      </div>
    </div>
  )
}

function CompactLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <span className="text-muted-foreground">{label}: </span>
      <span className="break-all text-foreground">{value}</span>
    </div>
  )
}

function AuditRows({
  emptyLabel,
  label,
  rows,
}: {
  emptyLabel?: string
  label: string
  rows: OptimizerAuditParameter[]
}) {
  const visible = rows.slice(0, 8)
  return (
    <div className="mt-3">
      <div className="mb-1.5 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      {visible.length === 0 ? (
        <div className="text-xs text-muted-foreground">{emptyLabel ?? 'No values'}</div>
      ) : (
        <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
          {visible.map((row) => (
            <div key={row.id} className="min-w-0 text-xs">
              <span className="text-muted-foreground">{row.id}: </span>
              <span className="break-words text-foreground">{row.value}</span>
            </div>
          ))}
          {rows.length > visible.length ? (
            <div className="text-xs text-muted-foreground">+{rows.length - visible.length} more</div>
          ) : null}
        </div>
      )}
    </div>
  )
}
