import {
  useCallback,
  useDeferredValue,
  useEffect,
  useRef,
  useState,
} from 'react'
import { TV_COLLECTOR_API_BASE_URL } from '../../lib/api'
import { useGlobalErrorBridge } from '../../lib/useGlobalErrorBridge'
import { CollectorPanel } from './imports/CollectorPanel'
import { CorpusTable } from './imports/CorpusTable'
import { DebugRunPanel } from './imports/DebugRunPanel'
import { ImportsHeader } from './imports/ImportsHeader'
import { StrategyScoutPanel } from './imports/StrategyScoutPanel'
import { useImportArtifactActions } from './imports/useImportArtifactActions'
import { useCorpusViewState } from './imports/useCorpusViewState'
import { useImportedStudioActions } from './imports/useImportedStudioActions'
import { useImportsRemoteState } from './imports/useImportsRemoteState'
import {
  buildCollectorServiceMessage,
  type CollectorRunMode,
  type CollectorScope,
  type CollectorSortMode,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type ImportsWorkspaceTab,
  type ScriptKindFilter,
} from './imports/utils'

type ImportedScriptsWorkspaceProps = {
  onOpenStudio?: (scriptId?: string | null) => void
  onOpenLibrary?: () => void
}

export default function ImportedScriptsWorkspace({
  onOpenStudio,
  onOpenLibrary,
}: ImportedScriptsWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ImportsWorkspaceTab>('scout')
  const [query, setQuery] = useState('')
  const [corpusView, setCorpusView] = useState<CorpusView>('imported')
  const [scriptKindFilter, setScriptKindFilter] = useState<ScriptKindFilter>('strategy')
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('all')
  const [focusFilter, setFocusFilter] = useState<DebugFocusFilter>('all')
  const [collectorScope, setCollectorScope] = useState<CollectorScope>('everything')
  const [collectorSortMode, setCollectorSortMode] = useState<CollectorSortMode>('both')
  const [collectorRunMode, setCollectorRunMode] = useState<CollectorRunMode>('continuous')
  const [pagesPerFeed, setPagesPerFeed] = useState('10')
  const [runSymbol, setRunSymbol] = useState('BINANCE:SOLUSDT')
  const [runTimeframe, setRunTimeframe] = useState('1w')
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(600)
  const listViewportRef = useRef<HTMLDivElement | null>(null)
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())
  const {
    imports,
    ignoredAttempts,
    collectorSnapshot,
    runSnapshot,
    loading,
    collectorLoading,
    collectorServiceStatus,
    collectorServiceMessage,
    collectorServicePinging,
    collectorServiceCommand,
    queueingIds,
    batchQueueingScope,
    collectorSubmitting,
    runSubmittingId,
    runStopping,
    workspaceError,
    setWorkspaceError,
    collectorActive,
    tradingViewRunActive,
    collectorCanResume,
    collectorBadgeState,
    collectorServiceBadgeState,
    collectorLogs,
    collectorCurrentAction,
    collectorServiceSummary,
    collectorServiceControlSummary,
    tradingViewRunBadgeState,
    tradingViewRunLogs,
    tradingViewRunCurrentAction,
    tradingViewGoldenScreenshotUrl,
    tradingViewGoldenScreenshotName,
    tradingViewLocalScreenshotUrl,
    tradingViewLocalScreenshotName,
    debugRunSummary,
    debugCaptureSummary,
    debugGoldenSummary,
    refreshWorkspace,
    pingCollectorService,
    handleRecheck,
    handleBatchRecheck,
    handleStartCollectorService,
    handleStopCollectorService,
    handleStartCollector,
    handleStopCollector,
    handleStartTradingViewRun,
    handleStopTradingViewRun,
  } = useImportsRemoteState({
    collectorScope,
    collectorSortMode,
    collectorRunMode,
    pagesPerFeed,
    runSymbol,
    runTimeframe,
  })

  useEffect(() => {
    const viewport = listViewportRef.current
    if (!viewport) return

    const updateMetrics = () => {
      setScrollTop(viewport.scrollTop)
      setViewportHeight(viewport.clientHeight)
    }

    updateMetrics()
    const handleScroll = () => setScrollTop(viewport.scrollTop)
    viewport.addEventListener('scroll', handleScroll, { passive: true })
    const observer = new ResizeObserver(updateMetrics)
    observer.observe(viewport)

    return () => {
      viewport.removeEventListener('scroll', handleScroll)
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    const viewport = listViewportRef.current
    if (!viewport) return
    viewport.scrollTop = 0
    setScrollTop(0)
  }, [corpusView, deferredQuery, focusFilter, healthFilter, scriptKindFilter])

  const { visibleRows, importsStats, nextIssue, virtualItems } = useCorpusViewState(
    {
      imports,
      ignoredAttempts,
      corpusView,
      scriptKindFilter,
      healthFilter,
      focusFilter,
      deferredQuery,
      scrollTop,
      viewportHeight,
    },
  )
  const { openingId, openScriptInStudio } = useImportedStudioActions({
    onOpenStudio,
    setWorkspaceError,
  })
  const { openingArtifactKey, openImportArtifact } = useImportArtifactActions({
    setWorkspaceError,
  })

  useGlobalErrorBridge(workspaceError, () => setWorkspaceError(null))

  const openNextIssue = useCallback(() => {
    if (!nextIssue) return
    void openScriptInStudio(nextIssue.script_id)
  }, [nextIssue, openScriptInStudio])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <ImportsHeader
          loading={loading}
          collectorLoading={collectorLoading}
          batchQueueingScope={batchQueueingScope}
          hasNextIssue={nextIssue !== null}
          onReload={() => void refreshWorkspace()}
          onRecheckIncorrect={() => void handleBatchRecheck('incorrect', scriptKindFilter)}
          onVerifyPending={() => void handleBatchRecheck('pending', scriptKindFilter)}
          onRecheckAll={() => void handleBatchRecheck('all', scriptKindFilter)}
          onOpenNextIssue={openNextIssue}
          onOpenLibrary={onOpenLibrary}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          importsStats={importsStats}
        />

        {activeTab === 'collector' ? (
          <CollectorPanel
            collectorBadgeState={collectorBadgeState}
            collectorServiceBadgeState={collectorServiceBadgeState}
            collectorSnapshot={collectorSnapshot}
            collectorLogs={collectorLogs}
            collectorCurrentAction={collectorCurrentAction}
            collectorServiceStatus={collectorServiceStatus}
            collectorServiceSummary={collectorServiceSummary}
            collectorServiceControlSummary={collectorServiceControlSummary}
            collectorServiceMessage={collectorServiceMessage ?? buildCollectorServiceMessage()}
            collectorServicePinging={collectorServicePinging}
            collectorServiceCommand={collectorServiceCommand}
            collectorSubmitting={collectorSubmitting}
            collectorCanResume={collectorCanResume}
            collectorActive={collectorActive}
            collectorScope={collectorScope}
            collectorSortMode={collectorSortMode}
            collectorRunMode={collectorRunMode}
            pagesPerFeed={pagesPerFeed}
            setCollectorScope={setCollectorScope}
            setCollectorSortMode={setCollectorSortMode}
            setCollectorRunMode={setCollectorRunMode}
            setPagesPerFeed={setPagesPerFeed}
            onStartCollectorService={() => void handleStartCollectorService()}
            onPingCollectorService={() => void pingCollectorService()}
            onStopCollectorService={() => void handleStopCollectorService()}
            onStartCollector={() => void handleStartCollector()}
            onStopCollector={() => void handleStopCollector()}
            collectorEndpoint={TV_COLLECTOR_API_BASE_URL}
          />
        ) : null}

        {activeTab === 'scout' ? (
          <StrategyScoutPanel
            onOpenScriptInStudio={(scriptId) => void openScriptInStudio(scriptId)}
            openingId={openingId}
          />
        ) : null}

        {activeTab === 'debug' ? (
          <DebugRunPanel
            runSnapshot={runSnapshot}
            tradingViewRunBadgeState={tradingViewRunBadgeState}
            tradingViewRunLogs={tradingViewRunLogs}
            tradingViewRunCurrentAction={tradingViewRunCurrentAction}
            runSymbol={runSymbol}
            runTimeframe={runTimeframe}
            setRunSymbol={setRunSymbol}
            setRunTimeframe={setRunTimeframe}
            runStopping={runStopping}
            tradingViewRunActive={tradingViewRunActive}
            onStopTradingViewRun={() => void handleStopTradingViewRun()}
            debugCaptureSummary={debugCaptureSummary}
            debugGoldenSummary={debugGoldenSummary}
            debugRunSummary={debugRunSummary}
            tradingViewGoldenScreenshotUrl={tradingViewGoldenScreenshotUrl}
            tradingViewGoldenScreenshotName={tradingViewGoldenScreenshotName}
            tradingViewLocalScreenshotUrl={tradingViewLocalScreenshotUrl}
            tradingViewLocalScreenshotName={tradingViewLocalScreenshotName}
          />
        ) : null}

        {activeTab === 'debug' ? (
          <CorpusTable
            visibleRows={visibleRows}
            virtualItems={virtualItems}
            collectorActive={collectorActive}
            corpusView={corpusView}
            setCorpusView={setCorpusView}
            scriptKindFilter={scriptKindFilter}
            setScriptKindFilter={setScriptKindFilter}
            healthFilter={healthFilter}
            setHealthFilter={setHealthFilter}
            focusFilter={focusFilter}
            setFocusFilter={setFocusFilter}
            query={query}
            setQuery={setQuery}
            workspaceError={null}
            listViewportRef={listViewportRef}
            openingId={openingId}
            openingArtifactKey={openingArtifactKey}
            queueingIds={queueingIds}
            runSubmittingId={runSubmittingId}
            runSnapshot={runSnapshot}
            runSymbol={runSymbol}
            runTimeframe={runTimeframe}
            onRecheck={(scriptId) => void handleRecheck(scriptId)}
            onOpenScriptInStudio={(scriptId) => void openScriptInStudio(scriptId)}
            onStartTradingViewRun={(scriptId) => void handleStartTradingViewRun(scriptId)}
            onOpenImportArtifact={(scriptId, kind) => void openImportArtifact(scriptId, kind)}
          />
        ) : null}
      </div>
    </main>
  )
}
