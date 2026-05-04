import { AlertTriangle, RefreshCw, Search } from 'lucide-react'
import type { StrategyScoutResponse } from '../../../lib/api'
import Button from '../../ui/Button'
import { CompactStat } from './Shared'
import { formatCount, formatDateTime } from './formatters'
import { buildStrategyScoutStats } from './strategyScoutModel'

interface StrategyScoutHeaderProps {
  result: StrategyScoutResponse | null
  loading: boolean
  error: string | null
  workspaceError: string | null
  limit: number
  groupLimit: number
  minScore: number
  includeDuplicates: boolean
  onLimitChange: (limit: number) => void
  onGroupLimitChange: (groupLimit: number) => void
  onMinScoreChange: (minScore: number) => void
  onIncludeDuplicatesChange: (includeDuplicates: boolean) => void
  onRefresh: () => void
}

export default function StrategyScoutHeader({
  result,
  loading,
  error,
  workspaceError,
  limit,
  groupLimit,
  minScore,
  includeDuplicates,
  onLimitChange,
  onGroupLimitChange,
  onMinScoreChange,
  onIncludeDuplicatesChange,
  onRefresh,
}: StrategyScoutHeaderProps) {
  const stats = buildStrategyScoutStats(result)

  return (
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
          <StrategyScoutSelect
            label="Limit"
            value={limit}
            options={[25, 50, 100, 200]}
            onChange={onLimitChange}
          />
          <StrategyScoutSelect
            label="Groups"
            value={groupLimit}
            options={[12, 24, 48, 72]}
            onChange={onGroupLimitChange}
          />
          <StrategyScoutSelect
            label="Min"
            value={minScore}
            options={[35, 45, 60, 75]}
            onChange={onMinScoreChange}
          />
          <label className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={includeDuplicates}
              onChange={(event) => onIncludeDuplicatesChange(event.target.checked)}
              className="h-4 w-4 rounded border-border bg-transparent"
            />
            Duplicates
          </label>
          <Button variant="secondary" size="sm" onClick={onRefresh} disabled={loading}>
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
  )
}

function StrategyScoutSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: number
  options: number[]
  onChange: (value: number) => void
}) {
  return (
    <label className="inline-flex items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs text-muted-foreground">
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="bg-transparent text-foreground outline-none"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}
