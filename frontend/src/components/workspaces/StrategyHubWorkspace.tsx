import { useI18n } from '../../i18n'
import ScriptSearchModal from '../ScriptSearchModal'
import StrategyPassportArtifactModal from './strategyHub/StrategyPassportArtifactModal'
import { StrategyHubWorkspaceHeaderSection } from './strategyHub/StrategyHubWorkspaceHeaderSection'
import { StrategyHubWorkspaceListSection } from './strategyHub/StrategyHubWorkspaceListSection'
import { useStrategyHubWorkspaceController } from './strategyHub/useStrategyHubWorkspaceController'

const STRATEGY_MODAL_KINDS = ['strategy'] as const

type StrategyHubWorkspaceProps = {
  selectedScriptId?: string | null
  onOpenStrategy: (scriptId: string) => void
  onOpenStudio: (scriptId: string) => void
  onOpenScan: (scriptId: string) => void
  onOpenBots: (scriptId: string) => void
  onOpenLibrary: () => void
  onDeletedActiveStrategy: () => void
}

export default function StrategyHubWorkspace({
  selectedScriptId,
  onOpenStrategy,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
  onOpenLibrary,
  onDeletedActiveStrategy,
}: StrategyHubWorkspaceProps) {
  const { t } = useI18n()
  const {
    activeScriptId,
    canCreateBot,
    canDeleteStrategy,
    canOpenLibraryWorkspace,
    canOpenScan,
    canOpenStudio,
    canRunSmartCheck,
    closePassportArtifact,
    closeStrategyModal,
    deletingScriptIds,
    deleteFromWorkspace,
    handleSmartRun,
    isLoading,
    isOpenStrategyModalOpen,
    isRefreshingStatus,
    loadWorkspace,
    openPassportArtifact,
    openStrategyImport,
    passportArtifactScript,
    query,
    scripts,
    setQuery,
    smartRuns,
    snapshotErrors,
    snapshots,
    summary,
    visibleScripts,
    workspaceScripts,
  } = useStrategyHubWorkspaceController({
    selectedScriptId,
    onDeletedActiveStrategy,
    onOpenLibrary,
  })

  return (
    <main className="flex-1 overflow-hidden px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <StrategyHubWorkspaceHeaderSection
          canOpenLibraryWorkspace={canOpenLibraryWorkspace}
          isLoading={isLoading}
          isRefreshingStatus={isRefreshingStatus}
          onImportStrategy={openStrategyImport}
          onQueryChange={setQuery}
          onRefresh={() => void loadWorkspace()}
          query={query}
          shownCount={visibleScripts.length}
          summary={summary}
          totalCount={workspaceScripts.length}
        />

        <StrategyHubWorkspaceListSection
          activeScriptId={activeScriptId}
          canCreateBot={canCreateBot}
          canDeleteStrategy={canDeleteStrategy}
          canOpenLibraryWorkspace={canOpenLibraryWorkspace}
          canOpenScan={canOpenScan}
          canOpenStudio={canOpenStudio}
          canRunSmartCheck={canRunSmartCheck}
          deletingScriptIds={deletingScriptIds}
          isLoading={isLoading}
          onDeleteScript={(script) => void deleteFromWorkspace(script)}
          onImportStrategy={openStrategyImport}
          onOpenBots={onOpenBots}
          onOpenPassport={openPassportArtifact}
          onOpenScan={onOpenScan}
          onOpenStrategy={onOpenStrategy}
          onOpenStudio={onOpenStudio}
          onRunSmartCheck={(scriptId, options) =>
            void handleSmartRun(scriptId, {
              depth: 'deep',
              force: options.force,
              marketFitAttempted: options.marketFitAttempted,
            })
          }
          scripts={scripts}
          snapshotErrors={snapshotErrors}
          snapshots={snapshots}
          smartRuns={smartRuns}
          visibleScripts={visibleScripts}
          workspaceScriptCount={workspaceScripts.length}
        />
      </div>

      <ScriptSearchModal
        open={isOpenStrategyModalOpen}
        scripts={scripts}
        activeScriptId={activeScriptId}
        onSelect={(scriptId, _script, meta) => {
          closeStrategyModal()
          onOpenStrategy(scriptId)
          void loadWorkspace()
          if (meta?.importedFromLibrary) {
            void handleSmartRun(scriptId, { depth: 'deep', importRun: true })
          }
        }}
        onClose={closeStrategyModal}
        onOpenLibrary={canOpenLibraryWorkspace ? onOpenLibrary : undefined}
        allowLibrary={false}
        title={t('strategyHub.openStrategy')}
        allowedKinds={STRATEGY_MODAL_KINDS}
        defaultKindFilter="strategy"
      />
      <StrategyPassportArtifactModal
        open={Boolean(passportArtifactScript)}
        scriptId={passportArtifactScript?.id ?? null}
        scriptName={passportArtifactScript?.name ?? null}
        onClose={closePassportArtifact}
      />
    </main>
  )
}
