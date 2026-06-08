import type { StrategyPassportArtifactSummary } from '../../../lib/api'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  passportTone,
  toneClassName,
} from './strategyHubModel'

export function ArtifactListItem({
  artifact,
  active,
  onSelect,
}: {
  artifact: StrategyPassportArtifactSummary
  active: boolean
  onSelect: () => void
}) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'w-full rounded-lg border px-3 py-2 text-left transition',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--primary)/0.10)]'
          : 'border-border/55 bg-[hsl(var(--surface-soft)/0.16)] hover:border-[hsl(var(--primary)/0.22)] hover:bg-[hsl(var(--surface-soft)/0.28)]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">
            {artifact.readiness_state}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
            <span>{formatRelativeTime(artifact.created_at)}</span>
            <span>{t('modal.passport.countSlots', { count: formatCount(artifact.market_slots) })}</span>
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 rounded-lg border px-2 py-1 text-right',
            toneClassName[passportTone(artifact.readiness_state)],
          )}
        >
          <div className="text-xs font-semibold">{formatPercent(artifact.trust_score)}</div>
        </div>
      </div>
    </button>
  )
}
