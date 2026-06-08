import type { ReactNode } from 'react'
import Button from '../../components/ui/Button'

export type CubeMetricTone = 'good' | 'neutral' | 'warning' | 'danger'

export function MetricCard({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: CubeMetricTone
}) {
  const valueClass =
    tone === 'good'
      ? 'text-[hsl(var(--tv-green))]'
      : tone === 'warning'
        ? 'text-[hsl(var(--tv-amber))]'
        : tone === 'danger'
          ? 'text-[hsl(var(--tv-red))]'
          : 'text-foreground'
  return (
    <div className="rounded-lg border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.11em] text-muted-foreground">{label}</div>
      <div className={`mt-1 font-mono text-[12px] tabular-nums ${valueClass}`}>{value}</div>
    </div>
  )
}

export function CubeActionButton({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <Button
      size="xs"
      variant="subtle"
      disabled={disabled}
      onClick={onClick}
      className="border-border/55 bg-[hsl(var(--surface-soft)/0.26)]"
    >
      {children}
    </Button>
  )
}
