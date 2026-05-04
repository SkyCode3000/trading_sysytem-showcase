import type { StrategyControlSnapshot } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  actionLabel,
  actionOutcomeLabel,
  formatActionTime,
  toneClassName,
} from './strategyControlModel'

type StrategyControlRecentActionsProps = {
  actions: StrategyControlSnapshot['actions']
}

export default function StrategyControlRecentActions({
  actions,
}: StrategyControlRecentActionsProps) {
  if (actions.length === 0) return null

  return (
    <div className="mt-3 border-t border-border/45 pt-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        {actions.map((action) => (
          <span
            key={action.id}
            className={cn(
              'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1',
              action.applied
                ? toneClassName.good
                : action.outcome === 'failed'
                  ? toneClassName.bad
                  : toneClassName.warn,
            )}
            title={action.reason}
          >
            <span className="font-semibold">{actionLabel(action.action, action.action)}</span>
            <span>{actionOutcomeLabel(action.outcome, action.applied)}</span>
            <span>{formatActionTime(action.created_at)}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
