import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import {
  api,
  type StrategyScoutCandidate,
  type StrategyScoutGroup,
  type StrategyScoutResponse,
} from '../../../lib/api'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import { CompactStat } from './Shared'
import { formatCount, formatDateTime, formatShortStatus } from './formatters'

type StrategyScoutPanelProps = {
  onOpenScriptInStudio: (scriptId: string) => void
  openingId: string | null
  workspaceError: string | null
}

type ScoutTone = 'prime' | 'candidate' | 'probe' | 'reject'

const tierToneClassName: Record<ScoutTone, string> = {
  prime:
    'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
  candidate:
    'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]',
  probe:
    'border-[hsl(var(--tv-amber)/0.30)] bg-[hsl(var(--tv-amber)/0.10)] text-[hsl(var(--tv-amber))]',
  reject:
    'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] text-destructive',
}

const scoreTone = (tier: string): ScoutTone => {
  if (tier === 'prime') return 'prime'
  if (tier === 'candidate') return 'candidate'
  if (tier === 'probe') return 'probe'
  return 'reject'
}

const actionLabel = (action: string) => {
  switch (action) {
    case 'run_probe':
      return 'Probe'
    case 'queue_compile':
      return 'Compile'
    case 'fix_compile':
      return 'Fix compile'
    case 'prepare_artifacts':
      return 'Prepare'
    case 'skip':
      return 'Skip'
    case 'review':
      return 'Review'
    default:
      return formatShortStatus(action)
  }
}

export function StrategyScoutPanel({
  onOpenScriptInStudio,
  openingId,
  workspaceError,
}: StrategyScoutPanelProps) {
  const [result, setResult] = useState<StrategyScoutResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [limit, setLimit] = useState(50)
  const [groupLimit, setGroupLimit] = useState(24)
  const [minScore, setMinScore] = useState(45)
  const [includeDuplicates, setIncludeDuplicates] = useState(false)

  const loadScout = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await api.strategyScout({
        limit,
        group_limit: groupLimit,
        min_score: minScore,
        include_duplicates: includeDuplicates,
      })
      setResult(response)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run Strategy Scout.')
    } finally {
      setLoading(false)
    }
  }, [groupLimit, includeDuplicates, limit, minScore])

  useEffect(() => {
    void loadScout()
  }, [loadScout])

  const stats = useMemo(
    () => ({
      total: result?.total_strategies ?? 0,
      scored: result?.scored ?? 0,
      shortlisted: result?.shortlisted ?? 0,
      families: result?.duplicate_families ?? 0,
      shownGroups: result?.groups.length ?? 0,
      hidden: result?.duplicate_hidden ?? 0,
    }),
    [result],
  )

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.2)]">
      <div className="border-b border-border/70 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[hsl(var(--primary)/0.25)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary))]">
                <Search size={15} />
              </span>
              <div>
                <div className="text-sm font-semibold text-foreground">Strategy Scout</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {result ? `Scanned ${formatDateTime(result.scanned_at)}` : 'Static shortlist'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
              <span>Limit</span>
              <select
                value={limit}
                onChange={(event) => setLimit(Number(event.target.value))}
                className="bg-transparent text-foreground outline-none"
              >
                {[25, 50, 100, 200].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
              <span>Groups</span>
              <select
                value={groupLimit}
                onChange={(event) => setGroupLimit(Number(event.target.value))}
                className="bg-transparent text-foreground outline-none"
              >
                {[12, 24, 48, 72].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
              <span>Min</span>
              <select
                value={minScore}
                onChange={(event) => setMinScore(Number(event.target.value))}
                className="bg-transparent text-foreground outline-none"
              >
                {[35, 45, 60, 75].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={includeDuplicates}
                onChange={(event) => setIncludeDuplicates(event.target.checked)}
                className="h-4 w-4 rounded border-border bg-transparent"
              />
              Duplicates
            </label>
            <Button variant="secondary" size="sm" onClick={() => void loadScout()} disabled={loading}>
              {loading ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Refresh
            </Button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <CompactStat label="Strategies" value={formatCount(stats.total)} />
          <CompactStat label="Scored" value={formatCount(stats.scored)} />
          <CompactStat label="Shortlist" value={formatCount(stats.shortlisted)} tone="success" />
          <CompactStat label="Families" value={formatCount(stats.families)} tone="warning" />
          <CompactStat label="Shown groups" value={formatCount(stats.shownGroups)} tone="success" />
          <CompactStat label="Hidden duplicates" value={formatCount(stats.hidden)} tone="warning" />
        </div>

        {error || workspaceError ? (
          <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-lg border border-[hsl(var(--tv-red)/0.30)] bg-[hsl(var(--tv-red)/0.10)] px-3 py-2 text-xs text-destructive">
            <AlertTriangle size={14} className="shrink-0" />
            <span className="truncate">{error ?? workspaceError}</span>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-3 py-3">
        {result && result.groups.length > 0 ? (
          <StrategyScoutGroupGrid
            groups={result.groups}
            openingId={openingId}
            onOpenScriptInStudio={onOpenScriptInStudio}
          />
        ) : null}

        <div className="mb-2 mt-4 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          <Search size={13} />
          Candidate Shortlist
        </div>
        <div className="grid gap-2">
          {(result?.items ?? []).map((candidate, index) => (
            <StrategyScoutRow
              key={candidate.script_id}
              candidate={candidate}
              rank={index + 1}
              opening={openingId === candidate.script_id}
              onOpenScriptInStudio={onOpenScriptInStudio}
            />
          ))}
        </div>

        {!loading && result && result.items.length === 0 ? (
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-4 py-8 text-center text-sm text-muted-foreground">
            No candidates matched the current scout filters.
          </div>
        ) : null}
      </div>
    </section>
  )
}

function StrategyScoutGroupGrid({
  groups,
  openingId,
  onOpenScriptInStudio,
}: {
  groups: StrategyScoutGroup[]
  openingId: string | null
  onOpenScriptInStudio: (scriptId: string) => void
}) {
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
  const tone = scoreTone(group.tier)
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
                tierToneClassName[tone],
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
            <span>{actionLabel(group.action)}</span>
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

function StrategyScoutRow({
  candidate,
  rank,
  opening,
  onOpenScriptInStudio,
}: {
  candidate: StrategyScoutCandidate
  rank: number
  opening: boolean
  onOpenScriptInStudio: (scriptId: string) => void
}) {
  const tone = scoreTone(candidate.tier)
  const primaryReason = candidate.reasons[0] ?? candidate.warnings[0] ?? 'Static profile ready.'
  const primaryWarning = candidate.blockers[0] ?? candidate.warnings[0] ?? null

  return (
    <article className="grid gap-3 rounded-lg border border-border/70 bg-[hsl(var(--surface)/0.22)] px-3 py-3 lg:grid-cols-[72px_minmax(260px,1.25fr)_minmax(220px,1fr)_minmax(220px,1fr)_190px]">
      <div className="flex items-start gap-2 lg:block">
        <div
          className={cn(
            'inline-flex min-w-[58px] items-center justify-center rounded-lg border px-2.5 py-2 text-sm font-semibold',
            tierToneClassName[tone],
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
              tierToneClassName[tone],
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
          <MiniMetric label="In" value={candidate.features.inputs} />
          <MiniMetric label="Ent" value={candidate.features.entry_calls} />
          <MiniMetric label="Exit" value={candidate.features.exit_calls} />
          <MiniMetric label="Risk" value={candidate.features.risk_controls} />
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
          {actionLabel(candidate.action)}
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

function MiniMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-1.5 py-1 text-center">
      <div className="font-semibold text-foreground">{formatCount(value)}</div>
      <div>{label}</div>
    </div>
  )
}
