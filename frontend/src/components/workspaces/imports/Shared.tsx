import type { ReactNode } from 'react'

export function CompactStat({
  label,
  value,
  tone = 'default',
}: {
  label: string
  value: string
  tone?: 'default' | 'success' | 'danger' | 'warning'
}) {
  const toneClassName =
    tone === 'success'
      ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
      : tone === 'danger'
        ? 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.1)] text-destructive'
        : tone === 'warning'
          ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-foreground'

  return (
    <div className={`rounded-full border px-3 py-1.5 text-xs ${toneClassName}`}>
      <span className="font-semibold">{label}</span>
      <span className="ml-2">{value}</span>
    </div>
  )
}

export function DetailCard({
  label,
  value,
  subtle,
}: {
  label: string
  value: string
  subtle?: boolean
}) {
  return (
    <div className="rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </div>
      <div
        className={`mt-1 text-sm ${subtle ? 'text-muted-foreground' : 'text-foreground'}`}
        title={value}
      >
        {value}
      </div>
    </div>
  )
}

export function ImportsTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition ${
        active
          ? 'border-[hsl(var(--primary)/0.35)] bg-[hsl(var(--primary)/0.14)] text-foreground'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}
