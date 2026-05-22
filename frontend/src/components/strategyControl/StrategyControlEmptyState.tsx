import { ShieldCheck } from 'lucide-react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'

type StrategyControlEmptyStateProps = {
  className?: string
}

export default function StrategyControlEmptyState({
  className,
}: StrategyControlEmptyStateProps) {
  const { t } = useI18n()

  return (
    <section className={cn('shell-panel-soft rounded-lg px-4 py-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.48)] text-muted-foreground">
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground">{t('strategyControl.status')}</div>
            <div className="truncate text-xs text-muted-foreground">
              {t('strategyControl.empty.selectStrategy')}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
