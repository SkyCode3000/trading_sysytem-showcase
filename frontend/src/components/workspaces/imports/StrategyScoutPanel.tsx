import { useCallback, useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import {
  api,
  type StrategyScoutResponse,
} from '../../../lib/api'
import { useGlobalErrorBridge } from '../../../lib/useGlobalErrorBridge'
import StrategyScoutCandidateRow from './StrategyScoutCandidateRow'
import StrategyScoutGroupGrid from './StrategyScoutGroups'
import StrategyScoutHeader from './StrategyScoutHeader'

type StrategyScoutPanelProps = {
  onOpenScriptInStudio: (scriptId: string) => void
  openingId: string | null
}

export function StrategyScoutPanel({
  onOpenScriptInStudio,
  openingId,
}: StrategyScoutPanelProps) {
  const [result, setResult] = useState<StrategyScoutResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [limit, setLimit] = useState(50)
  const [groupLimit, setGroupLimit] = useState(24)
  const [minScore, setMinScore] = useState(45)
  const [includeDuplicates, setIncludeDuplicates] = useState(false)

  useGlobalErrorBridge(error, () => setError(null))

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

  return (
    <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.2)]">
      <StrategyScoutHeader
        result={result}
        loading={loading}
        limit={limit}
        groupLimit={groupLimit}
        minScore={minScore}
        includeDuplicates={includeDuplicates}
        onLimitChange={setLimit}
        onGroupLimitChange={setGroupLimit}
        onMinScoreChange={setMinScore}
        onIncludeDuplicatesChange={setIncludeDuplicates}
        onRefresh={() => void loadScout()}
      />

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
            <StrategyScoutCandidateRow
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
