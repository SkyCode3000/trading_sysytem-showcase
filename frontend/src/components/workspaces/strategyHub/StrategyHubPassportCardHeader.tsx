import { Clock3, Loader2, Trash2 } from 'lucide-react'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import { cn } from '../../../lib/cn'
import {
  formatPercent,
  formatRelativeTime,
  riskTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'

export function StrategyHubPassportCardHeader({
  activeTone,
  canDelete,
  error,
  isRemovingFromWorkspace,
  onOpen,
  onRemoveFromWorkspace,
  readinessLabel,
  riskLevel,
  script,
  trustScore,
}: {
  activeTone: StrategyHubTone
  canDelete: boolean
  error?: string
  isRemovingFromWorkspace?: boolean
  onOpen: () => void
  onRemoveFromWorkspace: () => void
  readinessLabel?: string
  riskLevel?: string
  script: SavedScriptListItem
  trustScore?: number | null
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-4">
      <div className="min-w-0">
        <button
          type="button"
          onClick={onOpen}
          className="block max-w-full truncate text-left text-base font-semibold text-foreground transition hover:text-[hsl(var(--primary)/0.95)]"
          title={script.name}
        >
          {script.name}
        </button>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span
            className={cn(
              'inline-flex max-w-full rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.10em]',
              toneClassName[activeTone],
            )}
          >
            <span className="truncate">{readinessLabel ?? (error ? 'unavailable' : 'checking')}</span>
          </span>
          <span
            className={cn(
              'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
              toneClassName[riskTone(riskLevel)],
            )}
          >
            {riskLevel ?? 'risk'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Clock3 size={11} />
            {formatRelativeTime(script.updatedAt)}
          </span>
          <span>v{script.version}</span>
        </div>
      </div>
      <div className="flex shrink-0 items-start gap-2">
        <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-3 py-2 text-right">
          <div className="text-xl font-semibold text-foreground">
            {formatPercent(trustScore)}
          </div>
          <div className="mt-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Trust
          </div>
        </div>
        {canDelete ? (
          <button
            type="button"
            onClick={onRemoveFromWorkspace}
            disabled={isRemovingFromWorkspace}
            aria-label="Delete from workspace"
            title="Delete from workspace"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition hover:border-[hsl(var(--tv-red)/0.30)] hover:bg-[hsl(var(--tv-red)/0.10)] hover:text-destructive disabled:pointer-events-none disabled:opacity-60"
          >
            {isRemovingFromWorkspace ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Trash2 size={13} />
            )}
          </button>
        ) : null}
      </div>
    </div>
  )
}
