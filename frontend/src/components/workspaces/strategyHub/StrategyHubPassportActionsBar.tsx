import { FileText, MoreHorizontal } from 'lucide-react'
import { cn } from '../../../lib/cn'
import { StrategyCardAction, type StrategyCardActionConfig } from './StrategyHubCardAction'

export function StrategyHubPassportActionsBar({
  desktopActions,
  onOpenPassport,
  secondaryActions,
}: {
  desktopActions: StrategyCardActionConfig[]
  onOpenPassport: () => void
  secondaryActions: StrategyCardActionConfig[]
}) {
  return (
    <div className="border-t border-border/45 px-4 py-3">
      <div
        className={cn(
          'grid gap-2 min-[520px]:hidden',
          secondaryActions.length > 0 ? 'grid-cols-2' : 'grid-cols-1',
        )}
      >
        <StrategyCardAction icon={<FileText size={12} />} label="Passport" onClick={onOpenPassport} />
        {secondaryActions.length > 0 ? (
          <details className="group">
            <summary className="inline-flex min-h-9 w-full cursor-pointer list-none items-center justify-center gap-1.5 rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.20)] px-2 text-xs font-medium text-foreground transition hover:border-[hsl(var(--primary)/0.28)] hover:bg-[hsl(var(--surface-soft)/0.42)] [&::-webkit-details-marker]:hidden">
              <MoreHorizontal size={12} />
              More
            </summary>
            <div className="mt-2 grid gap-2 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] p-2">
              {secondaryActions.map((action) => (
                <StrategyCardAction
                  key={action.key}
                  icon={action.icon}
                  label={action.label}
                  onClick={action.onClick}
                  primary={action.primary}
                />
              ))}
            </div>
          </details>
        ) : null}
      </div>
      <div
        className="hidden gap-2 min-[520px]:grid"
        style={{ gridTemplateColumns: `repeat(${desktopActions.length}, minmax(0, 1fr))` }}
      >
        {desktopActions.map((action) => (
          <StrategyCardAction
            key={action.key}
            icon={action.icon}
            label={action.label}
            onClick={action.onClick}
            primary={action.primary}
          />
        ))}
      </div>
    </div>
  )
}
