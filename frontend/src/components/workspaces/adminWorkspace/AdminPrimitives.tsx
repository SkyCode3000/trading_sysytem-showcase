import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { UserAccessResponse, UserActionEvent } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import { toUserFacingErrorMessage } from '../../../lib/errorMessages'
import { formatFullDate, formatShortDate, roleLabel } from './formatters'
import OptimizerAuditEventDetails from './OptimizerAuditEventDetails'
import { userPrimaryLabel } from './userLabels'

export function TabButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean
  icon: LucideIcon
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-muted-foreground transition',
        active
          ? 'border border-primary/24 bg-[hsl(var(--primary)/0.13)] text-[hsl(var(--primary))]'
          : 'hover:bg-[hsl(var(--surface-soft)/0.48)] hover:text-foreground',
      )}
    >
      <Icon size={14} className="shrink-0" />
      {label}
    </button>
  )
}

export function MetricCard({
  icon: Icon,
  label,
  tone = 'default',
  value,
}: {
  icon: LucideIcon
  label: string
  tone?: 'default' | 'success' | 'danger'
  value: number | string
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-xs uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </div>
          <div className="mt-1 truncate text-2xl font-semibold text-foreground">{value}</div>
        </div>
        <div
          className={cn(
            'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border',
            tone === 'success'
              ? 'border-primary/20 bg-primary/10 text-primary'
              : tone === 'danger'
                ? 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
                : 'border-border/70 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
          )}
        >
          <Icon size={18} />
        </div>
      </div>
    </div>
  )
}

export function StatusBanner({
  message,
  onClose,
  tone,
}: {
  message: string
  onClose: () => void
  tone: 'danger' | 'success'
}) {
  const displayMessage = toUserFacingErrorMessage(message) ?? message

  return (
    <div
      className="pointer-events-none fixed inset-x-3 top-[8.25rem] z-[88] flex justify-end sm:inset-x-auto sm:right-4 sm:w-[min(30rem,calc(100vw-2rem))]"
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
    >
      <div
        className={cn(
          'pointer-events-auto w-full rounded-lg border px-4 py-3 text-sm shadow-[0_18px_40px_hsl(var(--shadow)/0.30)] backdrop-blur-md',
          tone === 'danger'
            ? 'border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--panel-bg)/0.96)] text-destructive'
            : 'border-primary/20 bg-[hsl(var(--panel-bg)/0.96)] text-primary',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <span>{displayMessage}</span>
          <button type="button" onClick={onClose} className="text-xs underline-offset-4 hover:underline">
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 size={16} className="animate-spin" />
      {label}
    </div>
  )
}

export function EmptyBlock({ compact = false, label }: { compact?: boolean; label: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-lg border border-dashed border-border/60 text-sm text-muted-foreground',
        compact ? 'min-h-16 p-3' : 'min-h-32 p-4',
      )}
    >
      {label}
    </div>
  )
}

export function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-foreground">{label}</span>
      {children}
    </label>
  )
}

export function SectionTitle({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <Icon size={15} className="text-primary" />
      {label}
    </div>
  )
}

export function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3">
      <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-1 truncate text-sm text-foreground">{value}</div>
    </div>
  )
}

export function IdentityMark({ large = false, user }: { large?: boolean; user: UserAccessResponse }) {
  const seed = userPrimaryLabel(user)
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg border border-primary/18 bg-primary/10 font-semibold text-primary',
        large ? 'h-14 w-14 text-lg' : 'h-10 w-10 text-sm',
      )}
    >
      {seed.charAt(0).toUpperCase()}
    </span>
  )
}

export function StatusPill({ status }: { status: string }) {
  const active = status === 'active'
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
        active
          ? 'border-primary/22 bg-primary/10 text-primary'
          : 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] text-destructive',
      )}
    >
      {status}
    </span>
  )
}

export function RolePill({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.36)] px-2 py-0.5 text-[11px] text-muted-foreground">
      {roleLabel(label)}
    </span>
  )
}

export function RiskPill({ risk }: { risk: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
        risk === 'high'
          ? 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] text-destructive'
          : risk === 'medium'
            ? 'border-amber-400/24 bg-amber-400/10 text-amber-200'
            : 'border-border/60 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground',
      )}
    >
      {risk}
    </span>
  )
}

export function ScopeButton({
  active,
  disabled,
  label,
  onClick,
}: {
  active: boolean
  disabled?: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-8 items-center rounded-lg border px-3 text-xs font-semibold transition disabled:opacity-50',
        active
          ? 'border-primary/24 bg-primary/10 text-primary'
          : 'border-border/60 text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.4)] hover:text-foreground',
      )}
    >
      {label}
    </button>
  )
}

export function EventRow({ compact = false, event }: { compact?: boolean; event: UserActionEvent }) {
  const Icon = event.success ? CheckCircle2 : AlertTriangle
  return (
    <div
      className={cn(
        'rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3',
        compact && 'p-2.5',
      )}
    >
      <div className="flex items-start gap-3">
        <div
          className={cn(
            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
            event.success
              ? 'border-primary/22 bg-primary/10 text-primary'
              : 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
          )}
        >
          <Icon size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="break-all text-sm font-semibold text-foreground">{event.action}</span>
            <RiskPill risk={event.risk_level} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{event.category}</span>
            {event.method ? <span>{event.method}</span> : null}
            {event.path ? <span className="max-w-[420px] truncate">{event.path}</span> : null}
            {event.status_code ? <span>{event.status_code}</span> : null}
            {event.duration_ms !== null && event.duration_ms !== undefined ? (
              <span>{event.duration_ms} ms</span>
            ) : null}
            <span>{formatFullDate(event.created_at)}</span>
          </div>
          {!compact && event.target_kind ? (
            <div className="mt-2 break-all text-xs text-muted-foreground">
              Target: {event.target_kind}
              {event.target_id ? ` / ${event.target_id}` : ''}
            </div>
          ) : null}
          {!compact ? <OptimizerAuditEventDetails event={event} /> : null}
          {!compact && Object.keys(event.metadata ?? {}).length > 0 ? (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                Metadata
              </summary>
              <pre className="mt-2 max-h-44 overflow-auto rounded-lg border border-border/60 bg-background/40 p-2 text-[11px] leading-5 text-muted-foreground">
                {JSON.stringify(event.metadata, null, 2)}
              </pre>
            </details>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export function SummaryRow({
  action,
  category,
  failed,
  latestAt,
  risk,
  succeeded,
  total,
}: {
  action: string
  category: string
  failed: number
  latestAt: string
  risk: string
  succeeded: number
  total: number
}) {
  const failureRate = total > 0 ? failed / total : 0
  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">{action}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {category} / {risk} / latest {formatShortDate(latestAt)}
          </div>
        </div>
        <div className="text-right text-sm font-semibold text-foreground">{total}</div>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.6)]">
        <div
          className={cn('h-full rounded-full', failureRate > 0 ? 'bg-destructive' : 'bg-primary')}
          style={{ width: `${Math.max(4, Math.round((1 - failureRate) * 100))}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{succeeded} ok</span>
        <span>{failed} failed</span>
      </div>
    </div>
  )
}
