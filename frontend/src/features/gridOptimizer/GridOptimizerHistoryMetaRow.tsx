import { cn } from '../../lib/cn'

type MetaRowProps = {
  label: string
  value: string
  valueClassName?: string
  className?: string
}

export function MetaRow({ label, value, valueClassName, className }: MetaRowProps) {
  return (
    <div className={cn('grid grid-cols-[72px_minmax(0,1fr)] items-start gap-2.5 text-[12px]', className)}>
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </span>
      <span className={cn('min-w-0 text-right font-medium text-foreground', valueClassName)}>
        {value}
      </span>
    </div>
  )
}
