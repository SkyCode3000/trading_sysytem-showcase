import type { ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import {
  formatDebugCheckLabel,
  getPipelineToneClassName,
  normalizeDebugCheckStatus,
  type PipelineStepSummary,
} from './utils'

export function StepCell({ step }: { step: PipelineStepSummary }) {
  return (
    <div
      className={`inline-flex min-w-0 items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${getPipelineToneClassName(step.tone)}`}
      title={step.detail ?? step.label}
    >
      <span className="truncate">{step.label}</span>
    </div>
  )
}

export function CheckCell({ status, detail }: { status?: string | null; detail?: string | null }) {
  const normalized = normalizeDebugCheckStatus(status)
  const tone =
    normalized === 'pass'
      ? 'pass'
      : normalized === 'fail'
        ? 'fail'
      : normalized === 'pending'
        ? 'pending'
        : normalized === 'warn'
          ? 'warn'
          : normalized === 'not_comparable'
            ? 'not_run'
            : 'not_run'

  return (
    <div
      className={`inline-flex min-w-0 items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${getPipelineToneClassName(tone)}`}
      title={detail ?? formatDebugCheckLabel(status)}
    >
      <span className="truncate">{formatDebugCheckLabel(status)}</span>
    </div>
  )
}

export function MetricCell({ value }: { value: string }) {
  return (
    <div className="truncate text-xs text-muted-foreground" title={value}>
      {value}
    </div>
  )
}

export function ArtifactButton({
  label,
  icon,
  available,
  busy,
  title,
  onClick,
}: {
  label: string
  icon: ReactNode
  available: boolean
  busy: boolean
  title: string
  onClick: () => void
}) {
  if (!available) {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-lg border border-border/60 px-2 py-1 text-[11px] text-muted-foreground/70"
        title={`${title} not available yet`}
      >
        {icon}
        {label}
      </span>
    )
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-70"
      title={title}
    >
      {busy ? <RefreshCw size={12} className="animate-spin" /> : icon}
      {label}
    </button>
  )
}
