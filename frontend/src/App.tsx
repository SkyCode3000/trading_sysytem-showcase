import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import Header from './components/Header'
import AppEventsController from './components/AppEventsController'
import NotificationsController from './components/NotificationsController'
// import GlobalStatusBar from './components/GlobalStatusBar'
import MarketDataController from './components/MarketDataController'
import { readUserSettings, type WorkspaceTab } from './lib/userSettings'
import {
  routeFromWorkspaceTab,
  scriptIdFromRoute,
  strategyRoute,
  useAppRoute,
} from './app/appRoutes'
import type { SettingsTab } from './components/SettingsModal'
import { useAuthStore } from './store/authStore'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from './lib/scriptCatalog'
import LoadingOverlay from './app/LoadingOverlay'
import WorkspaceFallback from './app/WorkspaceFallback'
import { buildRunLoadingUi } from './app/runLoadingUi'
import AuxPanelHost from './app/AuxPanelHost'
import WorkspaceRouter from './app/WorkspaceRouter'
import { useAuxPanelLayout } from './app/useAuxPanelLayout'

const SettingsModal = lazy(() => import('./components/SettingsModal'))
const AuthScreen = lazy(() => import('./components/AuthScreen'))
const ChartPanel = lazy(() => import('./components/ChartPanel'))

const initialUserSettings = readUserSettings()
const initialAppUi = initialUserSettings.appUi

function App() {
  const { isLoading, runStartedAt, runBarsCount, globalError, setGlobalError } = useAppStore(
    (state) => ({
      isLoading: state.isLoading,
      runStartedAt: state.runStartedAt,
      runBarsCount: state.runBarsCount,
      globalError: state.globalError,
      setGlobalError: state.setGlobalError,
    }),
    shallow
  )
  const {
    currentScript,
    setCompileLog,
    setCode,
    setCurrentScript,
    setResult,
    setScriptMetadata,
    setScripts,
  } = useAppStore(
    (state) => ({
      currentScript: state.currentScript,
      setCompileLog: state.setCompileLog,
      setCode: state.setCode,
      setCurrentScript: state.setCurrentScript,
      setResult: state.setResult,
      setScriptMetadata: state.setScriptMetadata,
      setScripts: state.setScripts,
    }),
    shallow
  )
  const { isReady, user, initialize } = useAuthStore(
    (state) => ({
      isReady: state.isReady,
      user: state.user,
      initialize: state.initialize,
    }),
    shallow
  )
  const { initialize: initializeTheme } = useThemeStore(
    (state) => ({ initialize: state.initialize }),
    shallow
  )
  const {
    activeTab,
    navigate,
    route,
  } = useAppRoute(
    initialAppUi?.activeWorkspace ?? 'strategies',
    initialUserSettings.lastOpenedScriptId ?? null,
  )
  const {
    auxPanel,
    auxPanelWidth,
    beginAuxPanelResize,
    closeAuxPanel,
    toggleAuxPanel,
  } = useAuxPanelLayout({
    activeTab,
    initialAppUi,
  })
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('llm')
  const [settingsKey, setSettingsKey] = useState(0)
  const [now, setNow] = useState(() => Date.now())

  const routeScriptId = scriptIdFromRoute(route)
  const lastStudioRouteScriptIdRef = useRef<string | null>(null)
  const params = new URLSearchParams(window.location.search)
  const isVisualTestMode = params.get('visualtest') === '1'

  const openSettings = (tab: SettingsTab = 'llm') => {
    setSettingsInitialTab(tab)
    setSettingsOpen(true)
  }

  const navigateToWorkspace = (tab: WorkspaceTab, scriptIdOverride?: string | null) => {
    const latestCurrentScriptId = useAppStore.getState().currentScript?.id ?? null
    navigate(
      routeFromWorkspaceTab(
        tab,
        route,
        scriptIdOverride ?? routeScriptId ?? latestCurrentScriptId ?? currentScript?.id ?? null,
      ),
    )
  }

  const navigateToStrategy = (scriptId: string | null, view: 'overview' | 'studio' | 'scan' | 'bots') => {
    navigate(strategyRoute(scriptId, view))
  }

  useEffect(() => {
    initialize()
  }, [initialize])

  useEffect(() => {
    if (user) {
      initializeTheme()
    }
  }, [user, initializeTheme])

  useEffect(() => {
    if (!isLoading) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 200)
    return () => window.clearInterval(timer)
  }, [isLoading])

  useEffect(() => {
    if (route.kind !== 'strategy' || route.view !== 'studio' || !route.scriptId) return
    if (lastStudioRouteScriptIdRef.current !== route.scriptId) {
      lastStudioRouteScriptIdRef.current = route.scriptId
      setCompileLog([])
      setResult(null)
      setScriptMetadata(null)
    }
    if (
      currentScript?.id === route.scriptId &&
      typeof currentScript.code === 'string' &&
      currentScript.code.length > 0
    ) {
      return
    }

    let cancelled = false
    void loadScript(route.scriptId)
      .then((script) => {
        if (cancelled) return
        setScripts(toScriptListItems(upsertCachedScript(script)))
        setCurrentScript(toScriptListItem(script))
        setCode(script.code)
      })
      .catch((err) => {
        if (!cancelled) {
          setGlobalError(err instanceof Error ? err.message : 'Failed to open strategy')
        }
      })

    return () => {
      cancelled = true
    }
  }, [
    currentScript?.code,
    currentScript?.id,
    route,
    setCode,
    setCompileLog,
    setCurrentScript,
    setGlobalError,
    setResult,
    setScriptMetadata,
    setScripts,
  ])

  const loadingUi = useMemo(
    () => buildRunLoadingUi({ isLoading, now, runBarsCount, runStartedAt }),
    [isLoading, now, runBarsCount, runStartedAt]
  )

  if (isVisualTestMode) {
    return (
      <div className="app-shell h-screen w-screen flex flex-col">
        <MarketDataController />
        <Header activeTab="studio" onTabChange={() => {}} />
        <div className="flex-1 min-h-0 px-4 pb-4">
          <div className="shell-panel h-full overflow-hidden rounded-lg">
            <Suspense fallback={<WorkspaceFallback />}>
              <ChartPanel />
            </Suspense>
          </div>
        </div>
      </div>
    )
  }

  if (!isReady) {
    return (
      <div className="app-shell h-screen w-screen flex items-center justify-center px-6">
        <div className="shell-panel rounded-lg px-8 py-6 text-center">
          <div className="section-kicker mb-3">Booting workspace</div>
          <div className="text-lg font-semibold text-foreground">Loading trading terminal...</div>
          <div className="mt-2 text-sm text-muted-foreground">
            Preparing scripts, theme and market context.
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <Suspense fallback={<WorkspaceFallback />}>
        <AuthScreen />
      </Suspense>
    )
  }

  return (
    <div
      className="app-shell h-screen flex flex-col text-foreground"
      data-aux-panel-open={auxPanel ? 'true' : 'false'}
    >
      <Header
        activeTab={activeTab}
        onTabChange={navigateToWorkspace}
        auxPanel={auxPanel}
        onToggleNotificationsPanel={() => toggleAuxPanel('notifications')}
        onToggleAiPanel={() => toggleAuxPanel('ai')}
        onToggleMonitorPanel={() => toggleAuxPanel('monitor')}
        onOpenSettings={() => openSettings('llm')}
      />
      {globalError && (
        <div
          className="mx-4 mt-1 flex items-center justify-between rounded-2xl border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-xs text-destructive shadow-[0_12px_30px_hsl(var(--shadow)/0.18)]"
          role="alert"
        >
          <span>{globalError}</span>
          <button
            type="button"
            onClick={() => setGlobalError(null)}
            className="rounded-full border border-[hsl(var(--tv-red)/0.35)] px-3 py-1 text-[11px] font-medium text-destructive transition hover:bg-[hsl(var(--tv-red)/0.18)]"
          >
            Close
          </button>
        </div>
      )}
      {activeTab !== 'bots' && <MarketDataController />}
      <NotificationsController />
      <AppEventsController />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <WorkspaceRouter
            activeTab={activeTab}
            route={route}
            routeScriptId={routeScriptId}
            navigate={navigate}
            navigateToStrategy={navigateToStrategy}
            navigateToWorkspace={navigateToWorkspace}
          />
        </div>
        {auxPanel && (
          <AuxPanelHost
            auxPanel={auxPanel}
            panelWidth={auxPanelWidth}
            settingsRevision={settingsKey}
            onClose={closeAuxPanel}
            onOpenSettings={openSettings}
            onStartResize={beginAuxPanelResize}
          />
        )}
      </div>

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            initialTab={settingsInitialTab}
            onClose={() => {
              setSettingsOpen(false)
              setSettingsKey((k: number) => k + 1)
            }}
          />
        </Suspense>
      )}

      {isLoading && <LoadingOverlay loadingUi={loadingUi} />}
    </div>
  )
}

export default App
