import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Layers,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import type { StrategyScoutCandidate } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import { formatCount, formatShortStatus } from './formatters'
import {
  formatStrategyScoutAction,
  resolveStrategyScoutTone,
  strategyScoutToneClassName,
} from './strategyScoutModel'

interface StrategyScoutCandidateRowProps {
  candidate: StrategyScoutCandidate
  rank: number
  opening: boolean
  onOpenScriptInStudio: (scriptId: string) => void
}

export default function StrategyScoutCandidateRow({
  candidate,
  rank,
  opening,
  onOpenScriptInStudio,
}: StrategyScoutCandidateRowProps) {
  const tone = resolveStrategyScoutTone(candidate.tier)
  const primaryReason = candidate.reasons[0] ?? candidate.warnings[0] ?? 'Static profile ready.'
  const primaryWarning = candidate.blockers[0] ?? candidate.warnings[0] ?? null

  return (
    <article className="grid gap-3 rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.22)] px-3 py-3 lg:grid-cols-[72px_minmax(260px,1.25fr)_minmax(220px,1fr)_minmax(220px,1fr)_190px]">
      <div className="flex items-start gap-2 lg:block">
        <div
          className={cn(
            'inline-flex min-w-[58px] items-center justify-center rounded-lg border px-2.5 py-2 text-sm font-semibold',
            strategyScoutToneClassName[tone],
          )}
        >
          {Math.round(candidate.score)}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground lg:text-center">
          #{rank}
        </div>
      </div>

      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {candidate.script_name}
          </h3>
          <span
            className={cn(
              'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
              strategyScoutToneClassName[tone],
            )}
          >
            {candidate.tier}
          </span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>{candidate.author_username ?? 'unknown author'}</span>
          <span>v{candidate.script_version}</span>
          <span>T {Math.round(candidate.trading_score)}</span>
          <span>Fit {Math.round(candidate.system_fit_score)}</span>
          <span>{formatCount(candidate.source.likes_count)} likes</span>
          <span>{formatCount(candidate.source.views_count)} views</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {candidate.tags.slice(0, 6).map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="min-w-0 text-xs">
        <div className="flex items-center gap-1.5 font-medium text-foreground">
          <CheckCircle2 size={13} className="text-[hsl(var(--tv-green))]" />
          Signal
        </div>
        <div className="mt-1 line-clamp-2 leading-5 text-muted-foreground" title={primaryReason}>
          {primaryReason}
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1 text-[10px] text-muted-foreground">
          <StrategyScoutMiniMetric label="In" value={candidate.features.inputs} />
          <StrategyScoutMiniMetric label="Ent" value={candidate.features.entry_calls} />
          <StrategyScoutMiniMetric label="Exit" value={candidate.features.exit_calls} />
          <StrategyScoutMiniMetric label="Risk" value={candidate.features.risk_controls} />
        </div>
      </div>

      <div className="min-w-0 text-xs">
        <div className="flex items-center gap-1.5 font-medium text-foreground">
          {primaryWarning ? (
            <AlertTriangle size={13} className="text-[hsl(var(--tv-amber))]" />
          ) : (
            <ShieldCheck size={13} className="text-[hsl(var(--tv-green))]" />
          )}
          Review
        </div>
        <div className="mt-1 line-clamp-2 leading-5 text-muted-foreground" title={primaryWarning ?? 'No blocking static issue detected.'}>
          {primaryWarning ?? 'No blocking static issue detected.'}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5">
            <Layers size={10} />
            family {candidate.family_group_size}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5">
            <Code2 size={10} />
            dup {candidate.exact_duplicate_count}
          </span>
          <span className="rounded-full border border-border/60 px-2 py-0.5">
            {candidate.features.lines} lines
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-start gap-2 lg:justify-end">
        <span className="inline-flex rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-2.5 py-1 text-[11px] text-muted-foreground">
          {formatStrategyScoutAction(candidate.action)}
        </span>
        <span className="inline-flex rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-2.5 py-1 text-[11px] text-muted-foreground">
          {formatShortStatus(candidate.source.engine_status)}
        </span>
        {candidate.detail_url ? (
          <a
            href={candidate.detail_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
          >
            Source
            <ExternalLink size={12} />
          </a>
        ) : null}
        <Button
          size="xs"
          variant="primary"
          disabled={opening}
          onClick={() => onOpenScriptInStudio(candidate.script_id)}
        >
          {opening ? <RefreshCw size={13} className="animate-spin" /> : null}
          Studio
        </Button>
      </div>
    </article>
  )
}

function StrategyScoutMiniMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-1.5 py-1 text-center">
      <div className="font-semibold text-foreground">{formatCount(value)}</div>
      <div>{label}</div>
    </div>
  )
}
