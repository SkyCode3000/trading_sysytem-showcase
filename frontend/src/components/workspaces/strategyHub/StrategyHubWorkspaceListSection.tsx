import { Globe2, Sparkles } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import { PassportListCard } from './StrategyHubCards'
import type { StrategyHubSmartRunState } from './StrategyHubSmartRunProgressPanel'

type WorkspaceSmartRunState = Omit<StrategyHubSmartRunState, 'isRunning'> & {
  marketFitAttempted?: boolean
}

type SmartRunStartOptions = {
  force: boolean
  marketFitAttempted: boolean
}

export function StrategyHubWorkspaceListSection({
  activeScriptId,
  canCreateBot,
  canDeleteStrategy,
  canOpenLibraryWorkspace,
  canOpenScan,
  canOpenStudio,
  canRunSmartCheck,
  deletingScriptIds,
  isLoading,
  onDeleteScript,
  onImportStrategy,
  onOpenBots,
  onOpenPassport,
  onOpenScan,
  onOpenStrategy,
  onOpenStudio,
  onRunSmartCheck,
  scripts,
  snapshotErrors,
  snapshots,
  smartRuns,
  visibleScripts,
  workspaceScriptCount,
}: {
  activeScriptId: string | null
  canCreateBot: boolean
  canDeleteStrategy: boolean
  canOpenLibraryWorkspace: boolean
  canOpenScan: boolean
  canOpenStudio: boolean
  canRunSmartCheck: boolean
  deletingScriptIds: ReadonlySet<string>
  isLoading: boolean
  onDeleteScript: (script: SavedScriptListItem) => void
  onImportStrategy: () => void
  onOpenBots: (scriptId: string) => void
  onOpenPassport: (script: SavedScriptListItem) => void
  onOpenScan: (scriptId: string) => void
  onOpenStrategy: (scriptId: string) => void
  onOpenStudio: (scriptId: string) => void
  onRunSmartCheck: (scriptId: string, options: SmartRunStartOptions) => void
  scripts: SavedScriptListItem[]
  snapshotErrors: Record<string, string>
  snapshots: Record<string, StrategyControlSnapshot>
  smartRuns: Record<string, WorkspaceSmartRunState | undefined>
  visibleScripts: SavedScriptListItem[]
  workspaceScriptCount: number
}) {
  const { t } = useI18n()

  if (isLoading && scripts.length === 0) {
    return (
      <section className="min-h-0 flex-1 overflow-y-auto">
        <div className="shell-panel flex min-h-[360px] items-center justify-center rounded-lg text-sm text-muted-foreground">
          {t('strategyHub.loading')}
        </div>
      </section>
    )
  }

  if (visibleScripts.length === 0) {
    return (
      <section className="min-h-0 flex-1 overflow-y-auto">
        <div className="shell-panel flex min-h-[420px] items-center justify-center rounded-lg px-6 text-center">
          <div>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-[hsl(var(--primary)/0.92)]">
              <Sparkles size={20} />
            </div>
            <div className="text-lg font-semibold text-foreground">
              {scripts.length === 0
                ? t('strategyHub.noStrategiesYet')
                : workspaceScriptCount === 0
                  ? t('strategyHub.noStrategiesWorkspace')
                  : t('strategyHub.noMatchingStrategies')}
            </div>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button size="md" variant="primary" onClick={onImportStrategy}>
                <Globe2 size={15} />
                {canOpenLibraryWorkspace
                  ? t('strategyHub.importStrategy')
                  : t('strategyHub.openStrategy')}
              </Button>
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className="min-h-0 flex-1 overflow-y-auto">
      <div
        className="grid gap-4 pb-1"
        style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}
      >
        {visibleScripts.map((script) => {
          const smartRun = smartRuns[script.id]
          const cardSmartRun = smartRun
            ? {
                isRunning: smartRun.status === 'running',
                status: smartRun.status,
                label: smartRun.label,
                message: smartRun.message,
                detail: smartRun.detail,
                error: smartRun.error,
                progress: smartRun.progress,
                timeline: smartRun.timeline,
              }
            : undefined

          return (
            <PassportListCard
              key={script.id}
              active={script.id === activeScriptId}
              error={snapshotErrors[script.id]}
              onOpen={() => onOpenStrategy(script.id)}
              onOpenBots={() => onOpenBots(script.id)}
              onOpenPassport={() => onOpenPassport(script)}
              onOpenScan={() => onOpenScan(script.id)}
              onOpenStudio={() => onOpenStudio(script.id)}
              onRemoveFromWorkspace={() => onDeleteScript(script)}
              onSmartRun={() =>
                onRunSmartCheck(script.id, {
                  force: ['done', 'error'].includes(smartRun?.status ?? ''),
                  marketFitAttempted: smartRun?.marketFitAttempted ?? false,
                })
              }
              canCreateBot={canCreateBot}
              canDelete={canDeleteStrategy}
              canOpenScan={canOpenScan}
              canOpenStudio={canOpenStudio}
              canRunSmartCheck={canRunSmartCheck}
              isRemovingFromWorkspace={deletingScriptIds.has(script.id)}
              script={script}
              smartRun={cardSmartRun}
              snapshot={snapshots[script.id]}
            />
          )
        })}
      </div>
    </section>
  )
}
