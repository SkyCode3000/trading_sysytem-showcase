import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Globe2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import {
  loadScripts,
  loadScriptsByIds,
  toScriptListItems,
  type SavedScriptListItem,
} from '../../lib/scriptCatalog'
import { useAppStore } from '../../store/appStore'
import ScriptSearchModal from '../ScriptSearchModal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import {
  HubStat,
  PassportListCard,
} from './strategyHub/StrategyHubCards'
import {
  PASSPORT_STATUS_LIMIT,
  STRATEGY_LIMIT,
  normalizeCachedScript,
  scriptMatchesQuery,
  summarizeHub,
} from './strategyHub/strategyHubModel'

const STRATEGY_MODAL_KINDS = ['strategy'] as const

type StrategyHubWorkspaceProps = {
  selectedScriptId?: string | null
  onOpenStrategy: (scriptId: string) => void
  onOpenStudio: (scriptId: string) => void
  onOpenScan: (scriptId: string) => void
  onOpenBots: (scriptId: string) => void
  onOpenLibrary: () => void
}

export default function StrategyHubWorkspace({
  selectedScriptId,
  onOpenStrategy,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
  onOpenLibrary,
}: StrategyHubWorkspaceProps) {
  const { cachedScripts, setScripts } = useAppStore(
    (state) => ({
      cachedScripts: state.scripts,
      setScripts: state.setScripts,
    }),
    shallow,
  )
  const [scripts, setLocalScripts] = useState<SavedScriptListItem[]>(() =>
    cachedScripts
      .filter((script) => script.kind === 'strategy')
      .map(normalizeCachedScript),
  )
  const [snapshots, setSnapshots] = useState<Record<string, StrategyControlSnapshot>>({})
  const [snapshotErrors, setSnapshotErrors] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [isOpenStrategyModalOpen, setIsOpenStrategyModalOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadStatuses = useCallback(
    async (items: SavedScriptListItem[]) => {
      const ids = Array.from(
        new Set([
          ...(selectedScriptId ? [selectedScriptId] : []),
          ...items.map((script) => script.id),
        ]),
      ).slice(0, PASSPORT_STATUS_LIMIT)
      if (ids.length === 0) {
        setSnapshots({})
        setSnapshotErrors({})
        return
      }

      setIsRefreshingStatus(true)
      try {
        const response = await api.strategyControlStatusBatch({ script_ids: ids })
        const nextSnapshots: Record<string, StrategyControlSnapshot> = {}
        const nextErrors: Record<string, string> = {}
        for (const item of response.items) {
          if (item.snapshot) {
            nextSnapshots[item.script_id] = item.snapshot
          } else if (item.error) {
            nextErrors[item.script_id] = item.error
          }
        }
        setSnapshots(nextSnapshots)
        setSnapshotErrors(nextErrors)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load strategy passports')
      } finally {
        setIsRefreshingStatus(false)
      }
    },
    [selectedScriptId],
  )

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const loaded = await loadScripts({
        kind: 'strategy',
        limit: STRATEGY_LIMIT,
        maxAgeMs: 30_000,
        scope: 'my',
      })
      const restored =
        selectedScriptId && !loaded.some((script) => script.id === selectedScriptId)
          ? await loadScriptsByIds([selectedScriptId]).catch(() => [])
          : []
      const merged = [
        ...restored,
        ...loaded.filter(
          (script) => !restored.some((restoredScript) => restoredScript.id === script.id),
        ),
      ]
      const nextScripts = toScriptListItems(merged)
      setLocalScripts(nextScripts)
      setScripts(nextScripts)
      await loadStatuses(nextScripts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load strategy workspace')
    } finally {
      setIsLoading(false)
    }
  }, [loadStatuses, selectedScriptId, setScripts])

  useEffect(() => {
    void loadWorkspace()
  }, [loadWorkspace])

  const normalizedQuery = query.trim().toLowerCase()
  const visibleScripts = useMemo(
    () => scripts.filter((script) => scriptMatchesQuery(script, normalizedQuery)),
    [normalizedQuery, scripts],
  )
  const selectedScript = scripts.find((script) => script.id === selectedScriptId) ?? null
  const activeScriptId = selectedScript?.id ?? selectedScriptId ?? null
  const loadedSnapshots = useMemo(() => Object.values(snapshots), [snapshots])
  const summary = useMemo(() => summarizeHub(loadedSnapshots), [loadedSnapshots])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel rounded-lg px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[hsl(var(--primary)/0.92)]" />
                <h2 className="text-base font-semibold text-foreground">Strategy passports</h2>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {visibleScripts.length} shown / {scripts.length} imported strategies
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()} disabled={isLoading || isRefreshingStatus}>
                <RefreshCw
                  size={14}
                  className={isLoading || isRefreshingStatus ? 'animate-spin' : undefined}
                />
                Refresh
              </Button>
              <Button size="sm" variant="primary" onClick={() => setIsOpenStrategyModalOpen(true)}>
                <Globe2 size={14} />
                Import strategy
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <HubStat label="Ready" value={summary.ready} tone="good" />
            <HubStat label="Blocked" value={summary.blocked} tone={summary.blocked > 0 ? 'bad' : 'neutral'} />
            <HubStat label="Active scans" value={summary.activeScans} tone={summary.activeScans > 0 ? 'running' : 'neutral'} />
            <HubStat label="Live bots" value={summary.runningBots} tone={summary.runningBots > 0 ? 'good' : 'neutral'} />
          </div>

          <div className="mt-4 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search strategies"
                className="pl-9"
              />
            </div>
          </div>
        </section>

        {error ? (
          <div className="rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-4 py-3 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <section className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && scripts.length === 0 ? (
            <div className="shell-panel flex min-h-[360px] items-center justify-center rounded-lg text-sm text-muted-foreground">
              Loading strategies...
            </div>
          ) : visibleScripts.length === 0 ? (
            <div className="shell-panel flex min-h-[420px] items-center justify-center rounded-lg px-6 text-center">
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-[hsl(var(--primary)/0.92)]">
                  <Sparkles size={20} />
                </div>
                <div className="text-lg font-semibold text-foreground">
                  {scripts.length === 0 ? 'No strategies yet' : 'No matching strategies'}
                </div>
                <Button
                  size="md"
                  variant="primary"
                  className="mt-5"
                  onClick={() => setIsOpenStrategyModalOpen(true)}
                >
                  <Globe2 size={15} />
                  Open strategy
                </Button>
              </div>
            </div>
          ) : (
            <div
              className="grid justify-start gap-4 pb-1"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 420px))' }}
            >
              {visibleScripts.map((script) => (
                <PassportListCard
                  key={script.id}
                  active={script.id === activeScriptId}
                  error={snapshotErrors[script.id]}
                  onOpen={() => onOpenStrategy(script.id)}
                  onOpenBots={() => onOpenBots(script.id)}
                  onOpenScan={() => onOpenScan(script.id)}
                  onOpenStudio={() => onOpenStudio(script.id)}
                  script={script}
                  snapshot={snapshots[script.id]}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ScriptSearchModal
        open={isOpenStrategyModalOpen}
        scripts={scripts}
        activeScriptId={activeScriptId}
        onSelect={(scriptId) => {
          setIsOpenStrategyModalOpen(false)
          onOpenStrategy(scriptId)
          void loadWorkspace()
        }}
        onClose={() => setIsOpenStrategyModalOpen(false)}
        onOpenLibrary={onOpenLibrary}
        title="Open strategy"
        allowedKinds={STRATEGY_MODAL_KINDS}
        defaultKindFilter="strategy"
      />
    </main>
  )
}
