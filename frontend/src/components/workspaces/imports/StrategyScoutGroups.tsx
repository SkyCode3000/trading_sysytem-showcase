import { Layers, RefreshCw } from 'lucide-react'
import type { StrategyScoutGroup } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import { formatCount } from './formatters'
import {
  formatStrategyScoutAction,
  resolveStrategyScoutTone,
  strategyScoutToneClassName,
} from './strategyScoutModel'

interface StrategyScoutGroupGridProps {
  groups: StrategyScoutGroup[]
  openingId: string | null
  onOpenScriptInStudio: (scriptId: string) => void
}

export default function StrategyScoutGroupGrid({
  groups,
  openingId,
  onOpenScriptInStudio,
}: StrategyScoutGroupGridProps) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        <Layers size={13} />
        Strategy Families
      </div>
      <div className="grid gap-2 xl:grid-cols-2">
        {groups.map((group) => (
          <StrategyScoutGroupCard
            key={group.family_key}
            group={group}
            opening={openingId === group.representative_script_id}
            onOpenScriptInStudio={onOpenScriptInStudio}
          />
        ))}
      </div>
    </div>
  )
}

function StrategyScoutGroupCard({
  group,
  opening,
  onOpenScriptInStudio,
}: {
  group: StrategyScoutGroup
  opening: boolean
  onOpenScriptInStudio: (scriptId: string) => void
}) {
  const tone = resolveStrategyScoutTone(group.tier)
  const riskLabel =
    group.blocker_count > 0
      ? `${group.blocker_count} blocker`
      : group.repaint_flags > 0 || group.security_calls > 0
        ? `${group.repaint_flags + group.security_calls} review`
        : `${group.warning_count} warning`

  return (
    <article className="rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.24)] px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold',
                strategyScoutToneClassName[tone],
              )}
            >
              {Math.round(group.top_score)} top / {Math.round(group.average_score)} avg
            </span>
            <span className="rounded-full border border-border/60 px-2.5 py-1 text-[11px] text-muted-foreground">
              {formatCount(group.size)} scripts
            </span>
          </div>
          <h3 className="mt-2 truncate text-sm font-semibold text-foreground">
            {group.representative_script_name}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{group.representative_author_username ?? 'unknown author'}</span>
            <span>{formatStrategyScoutAction(group.action)}</span>
            <span>{riskLabel}</span>
          </div>
        </div>

        <Button
          size="xs"
          variant="secondary"
          disabled={opening}
          onClick={() => onOpenScriptInStudio(group.representative_script_id)}
        >
          {opening ? <RefreshCw size={13} className="animate-spin" /> : null}
          Open rep
        </Button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {group.tags.slice(0, 6).map((tag) => (
          <span
            key={tag}
            className="rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-2 py-0.5 text-[10px] text-muted-foreground"
          >
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-3 grid gap-1.5 text-[11px] text-muted-foreground">
        {group.sample_scripts.slice(0, 3).map((item) => (
          <div key={item.script_id} className="flex min-w-0 items-center justify-between gap-2">
            <span className="truncate">{item.script_name}</span>
            <span className="shrink-0 font-medium text-foreground">{Math.round(item.score)}</span>
          </div>
        ))}
      </div>
    </article>
  )
}
