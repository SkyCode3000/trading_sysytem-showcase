import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Bot,
  Code2,
  Gauge,
  Globe2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  loadScripts,
  loadScriptsByIds,
  toScriptListItems,
  type SavedScriptListItem,
} from '../../lib/scriptCatalog'
import { useAppStore } from '../../store/appStore'
import ScriptSearchModal from '../ScriptSearchModal'
import StrategyControlCard from '../StrategyControlCard'
import Button from '../ui/Button'
import Input from '../ui/Input'
import {
  HubStat,
  PassportDetail,
  PassportListCard,
} from './strategyHub/StrategyHubCards'
import {
  PASSPORT_STATUS_LIMIT,
  STRATEGY_LIMIT,
  formatRelativeTime,
  normalizeCachedScript,
  passportTone,
  scriptMatchesQuery,
  summarizeHub,
  toneClassName,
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
      .filter((script) => script.kind !== 'library')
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
  const selectedScript =
    scripts.find((script) => script.id === selectedScriptId) ?? visibleScripts[0] ?? null
  const selectedSnapshot = selectedScript ? snapshots[selectedScript.id] : null
  const loadedSnapshots = useMemo(() => Object.values(snapshots), [snapshots])
  const summary = useMemo(() => summarizeHub(loadedSnapshots), [loadedSnapshots])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[390px_minmax(0,1fr)]">
        <aside className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg">
          <div className="border-b border-border/70 bg-[hsl(var(--surface-soft)/0.20)] px-4 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className="text-[hsl(var(--primary)/0.92)]" />
                  <h2 className="text-sm font-semibold text-foreground">Strategy passports</h2>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {scripts.length} saved strategies
                </div>
              </div>
              <Button size="xs" variant="secondary" onClick={() => setIsOpenStrategyModalOpen(true)}>
                <Globe2 size={13} />
                Import
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <HubStat label="Ready" value={summary.ready} tone="good" />
              <HubStat label="Blocked" value={summary.blocked} tone={summary.blocked > 0 ? 'bad' : 'neutral'} />
              <HubStat label="Scans" value={summary.activeScans} tone={summary.activeScans > 0 ? 'running' : 'neutral'} />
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
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void loadWorkspace()}
                disabled={isLoading || isRefreshingStatus}
                title="Refresh strategy passports"
              >
                <RefreshCw
                  size={14}
                  className={isLoading || isRefreshingStatus ? 'animate-spin' : undefined}
                />
              </Button>
            </div>
          </div>

          {error ? (
            <div className="border-b border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-4 py-3 text-xs text-destructive">
              {error}
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {isLoading && scripts.length === 0 ? (
              <div className="flex min-h-[300px] items-center justify-center text-sm text-muted-foreground">
                Loading strategies...
              </div>
            ) : visibleScripts.length === 0 ? (
              <div className="flex min-h-[300px] items-center justify-center rounded-lg border border-dashed border-border/70 px-5 text-center">
                <div>
                  <div className="text-sm font-semibold text-foreground">No strategies</div>
                  <div className="mt-2 text-xs leading-5 text-muted-foreground">
                    Import or save a Pine strategy to create its passport.
                  </div>
                  <Button
                    size="sm"
                    variant="primary"
                    className="mt-4"
                    onClick={() => setIsOpenStrategyModalOpen(true)}
                  >
                    <Globe2 size={14} />
                    Import strategy
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {visibleScripts.map((script) => (
                  <PassportListCard
                    key={script.id}
                    active={script.id === selectedScript?.id}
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
          </div>
        </aside>

        <section className="flex min-h-0 flex-col gap-4 overflow-hidden">
          {selectedScript ? (
            <>
              <div className="shell-panel flex flex-wrap items-start justify-between gap-4 rounded-lg px-5 py-4">
                <div className="min-w-0">
                  <div className="section-kicker">Selected Strategy</div>
                  <h2 className="mt-1 truncate text-2xl font-semibold text-foreground">
                    {selectedScript.name}
                  </h2>
                  <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                    <span className="rounded-full border border-border/65 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1">
                      v{selectedScript.version}
                    </span>
                    <span className="rounded-full border border-border/65 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1">
                      updated {formatRelativeTime(selectedScript.updatedAt)}
                    </span>
                    {selectedSnapshot?.passport ? (
                      <span
                        className={cn(
                          'rounded-full border px-2.5 py-1 font-medium',
                          toneClassName[passportTone(selectedSnapshot.passport.readiness_state)],
                        )}
                      >
                        {selectedSnapshot.passport.readiness_label}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => onOpenStudio(selectedScript.id)}>
                    <Code2 size={14} />
                    Studio
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => onOpenScan(selectedScript.id)}>
                    <Gauge size={14} />
                    Scan
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => onOpenBots(selectedScript.id)}>
                    <Bot size={14} />
                    Bots
                  </Button>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-4 pb-1">
                  <StrategyControlCard
                    scriptId={selectedScript.id}
                    scriptName={selectedScript.name}
                    context="lab"
                    onOpenStudio={() => onOpenStudio(selectedScript.id)}
                    onOpenScan={() => onOpenScan(selectedScript.id)}
                    onOpenBots={() => onOpenBots(selectedScript.id)}
                  />
                  <PassportDetail snapshot={selectedSnapshot} />
                </div>
              </div>
            </>
          ) : (
            <div className="shell-panel flex min-h-0 flex-1 items-center justify-center rounded-lg px-6 text-center">
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-[hsl(var(--primary)/0.92)]">
                  <Sparkles size={20} />
                </div>
                <div className="text-xl font-semibold text-foreground">Strategy Hub</div>
                <div className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                  Import strategies, monitor readiness, and open the exact workflow that needs attention.
                </div>
                <Button
                  size="md"
                  variant="primary"
                  className="mt-5"
                  onClick={() => setIsOpenStrategyModalOpen(true)}
                >
                  <Globe2 size={15} />
                  Import strategy
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <ScriptSearchModal
        open={isOpenStrategyModalOpen}
        scripts={scripts}
        activeScriptId={selectedScript?.id ?? selectedScriptId ?? null}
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
