import type { ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {children}
    </div>
  )
}

export function SummaryChip({ label, value }: { label: string; value: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-1 text-[11px] text-muted-foreground">
      <span className="uppercase tracking-[0.12em]">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </span>
  )
}

export function InputCard({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] p-3.5">
      <div className="mb-2.5 text-sm font-medium text-foreground">{label}</div>
      {children}
    </div>
  )
}

export function BooleanPills({
  value,
  onChange,
}: {
  value: boolean
  onChange: (nextValue: boolean) => void
}) {
  const { t } = useI18n()
  return (
    <div className="inline-flex items-center gap-1 rounded-[12px] border border-border/75 bg-[hsl(var(--surface-soft)/0.42)] p-1">
      {[true, false].map((option) => {
        const selected = value === option
        return (
          <button
            key={String(option)}
            type="button"
            onClick={() => onChange(option)}
            className={cn(
              'rounded-[9px] px-3 py-1.5 text-[11px] font-medium transition',
              selected
                ? 'bg-[hsl(var(--surface)/0.96)] text-[hsl(var(--primary)/0.92)] shadow-[0_0_0_1px_hsl(var(--primary)/0.14)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option ? t('common.true') : t('common.false')}
          </button>
        )
      })}
    </div>
  )
}

export function SummaryRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2.5">
      <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="truncate text-sm font-medium text-foreground">{value}</span>
    </div>
  )
}
