import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {children}
      </span>
      <div className="h-px flex-1 bg-border/50" />
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <label className="block text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  )
}

export function StatusPill({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean
  activeLabel: string
  inactiveLabel: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
        active
          ? 'border-[hsl(var(--tv-green)/0.25)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.46)] text-muted-foreground'
      }`}
    >
      {active ? activeLabel : inactiveLabel}
    </span>
  )
}

export function SettingsCard({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'rounded-[20px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.2),hsl(var(--surface)/0.96))] p-5 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]',
        className
      )}
    >
      {children}
    </section>
  )
}

export function SettingsHero({
  eyebrow,
  title,
  description,
  aside,
  className,
}: {
  eyebrow: string
  title: string
  description: ReactNode
  aside?: ReactNode
  className?: string
}) {
  return (
    <SettingsCard
      className={cn(
        'bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.38),hsl(var(--surface)/0.98))]',
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/78">
            {eyebrow}
          </div>
          <div className="mt-2 text-lg font-semibold text-foreground">{title}</div>
          <div className="mt-2 text-sm leading-6 text-muted-foreground">{description}</div>
        </div>
        {aside ? <div className="flex flex-wrap gap-2">{aside}</div> : null}
      </div>
    </SettingsCard>
  )
}

export function SettingsActionBar({
  note,
  children,
  className,
}: {
  note?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] px-4 py-3',
        className
      )}
    >
      <div className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
        {note ?? '\u00A0'}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  )
}
