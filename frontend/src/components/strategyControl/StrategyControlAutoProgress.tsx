import type { StrategyControlAutoCheckStage } from './useStrategyControlAutoChecks'
import { cn } from '../../lib/cn'
import { formatProgress } from './strategyControlModel'

type StrategyControlAutoProgressProps = {
  autoStage: StrategyControlAutoCheckStage | null
  compact: boolean
  context: 'studio' | 'lab' | 'scan' | 'bots'
}

export default function StrategyControlAutoProgress({
  autoStage,
  compact,
  context,
}: StrategyControlAutoProgressProps) {
  if (context !== 'lab' || compact || !autoStage) return null

  return (
    <div className="mt-3 rounded-lg border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.07)] px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-foreground">{autoStage.label}</span>
        <span className="font-medium text-[hsl(var(--primary)/0.95)]">
          {formatProgress(autoStage.progress)}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.72)]">
        <div
          className={cn(
            'h-full rounded-full bg-[hsl(var(--primary)/0.88)] transition-all duration-500',
            typeof autoStage.progress === 'number' ? '' : 'animate-pulse',
          )}
          style={{
            width:
              typeof autoStage.progress === 'number'
                ? `${Math.max(3, Math.min(100, autoStage.progress * 100))}%`
                : '34%',
          }}
        />
      </div>
      <div className="mt-1.5 truncate text-[11px] text-muted-foreground" title={autoStage.detail}>
        {autoStage.detail}
      </div>
    </div>
  )
}
