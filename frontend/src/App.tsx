import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import Header from './components/Header'
import AppEventsController from './components/AppEventsController'
import NotificationsController from './components/NotificationsController'
// import GlobalStatusBar from './components/GlobalStatusBar'
import MarketDataController from './components/MarketDataController'
import {
  readUserSettings,
  updateUserSettings,
  type AuxPanel,
  type WorkspaceTab,
} from './lib/userSettings'
import type { SettingsTab } from './components/SettingsModal'
import { useAuthStore } from './store/authStore'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'
import LoadingOverlay from './app/LoadingOverlay'
import WorkspaceFallback from './app/WorkspaceFallback'
import WorkspaceGuide from './app/WorkspaceGuide'
import { buildRunLoadingUi } from './app/runLoadingUi'

const AiChatPanel = lazy(() => import('./components/AiChatPanel'))
const NotificationsPanel = lazy(() => import('./components/NotificationsPanel'))
const SettingsModal = lazy(() => import('./components/SettingsModal'))
const SystemMonitorPanel = lazy(() => import('./components/SystemMonitorPanel'))

const AuthScreen = lazy(() => import('./components/AuthScreen'))
const ChartPanel = lazy(() => import('./components/ChartPanel'))
const EditorWorkspace = lazy(() => import('./components/workspaces/EditorWorkspace'))
const StrategyResearchWorkspace = lazy(
  () => import('./components/workspaces/StrategyResearchWorkspace')
)
const OptimizerWorkspace = lazy(() => import('./components/workspaces/OptimizerWorkspace'))
const TradingViewLibraryWorkspace = lazy(
  () => import('./components/workspaces/TradingViewLibraryWorkspace')
)
const ImportedScriptsWorkspace = lazy(
  () => import('./components/workspaces/ImportedScriptsWorkspace')
)
const BotsWorkspace = lazy(() => import('./components/workspaces/BotsWorkspace'))

const initialUserSettings = readUserSettings()
const initialAppUi = initialUserSettings.appUi

const clampAuxPanelWidth = (value: number | undefined, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(300, Math.min(700, value))
    : fallback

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
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(
    () => initialAppUi?.activeWorkspace ?? 'editor'
  )
  const [auxPanel, setAuxPanel] = useState<AuxPanel>(() => initialAppUi?.auxPanel ?? null)
  const [aiPanelWidth, setAiPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.aiPanelWidth, 420)
  )
  const [monitorPanelWidth, setMonitorPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.monitorPanelWidth, 420)
  )
  const [notificationsPanelWidth, setNotificationsPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.notificationsPanelWidth, 440)
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>('llm')
  const [settingsKey, setSettingsKey] = useState(0)
  const isDraggingAi = useRef(false)
  const rafAi = useRef<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const auxPanelWidth =
    auxPanel === 'monitor'
      ? monitorPanelWidth
      : auxPanel === 'notifications'
        ? notificationsPanelWidth
        : aiPanelWidth

  const params = new URLSearchParams(window.location.search)
  const isVisualTestMode = params.get('visualtest') === '1'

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
    const timer = window.setTimeout(() => {
      updateUserSettings({
        appUi: {
          activeWorkspace: activeTab,
          auxPanel,
          aiPanelWidth,
          monitorPanelWidth,
          notificationsPanelWidth,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [activeTab, aiPanelWidth, auxPanel, monitorPanelWidth, notificationsPanelWidth])

  const loadingUi = useMemo(
    () => buildRunLoadingUi({ isLoading, now, runBarsCount, runStartedAt }),
    [isLoading, now, runBarsCount, runStartedAt]
  )

  if (isVisualTestMode) {
    return (
      <div className="app-shell h-screen w-screen flex flex-col">
        <MarketDataController />
        <Header activeTab="editor" onTabChange={() => {}} />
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
    <div className="app-shell h-screen flex flex-col text-foreground">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        auxPanel={auxPanel}
        onToggleNotificationsPanel={() =>
          setAuxPanel((current) => (current === 'notifications' ? null : 'notifications'))
        }
        onToggleAiPanel={() => setAuxPanel((current) => (current === 'ai' ? null : 'ai'))}
        onToggleMonitorPanel={() => setAuxPanel((current) => (current === 'monitor' ? null : 'monitor'))}
        onOpenSettings={() => {
          setSettingsInitialTab('llm')
          setSettingsOpen(true)
        }}
      />
      <WorkspaceGuide activeTab={activeTab} onNavigate={setActiveTab} />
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
          <Suspense fallback={<WorkspaceFallback />}>
            {activeTab === 'editor' && (
              <EditorWorkspace
                onOpenLibrary={() => setActiveTab('library')}
              />
            )}
            {activeTab === 'research' && (
              <StrategyResearchWorkspace
                onOpenStudio={() => setActiveTab('editor')}
                onOpenLab={() => setActiveTab('optimizer')}
                onOpenBots={() => setActiveTab('bots')}
                onOpenLibrary={() => setActiveTab('library')}
              />
            )}
            {activeTab === 'optimizer' && (
              <OptimizerWorkspace
                onOpenStudio={() => setActiveTab('editor')}
                onOpenBots={() => setActiveTab('bots')}
              />
            )}
            {activeTab === 'library' && (
              <TradingViewLibraryWorkspace onOpenStudio={() => setActiveTab('editor')} />
            )}
            {activeTab === 'imports' && (
              <ImportedScriptsWorkspace
                onOpenStudio={() => setActiveTab('editor')}
                onOpenLibrary={() => setActiveTab('library')}
              />
            )}
            {activeTab === 'bots' && <BotsWorkspace />}
          </Suspense>
        </div>
        {auxPanel && (
          <>
            <div
              className="group flex h-full w-4 flex-shrink-0 cursor-col-resize items-center justify-center"
              onMouseDown={() => {
                isDraggingAi.current = true
                document.body.style.cursor = 'col-resize'
                document.body.style.userSelect = 'none'
                const onMove = (e: MouseEvent) => {
                  if (!isDraggingAi.current) return
                  const w = Math.max(300, Math.min(700, window.innerWidth - e.clientX))
                  if (rafAi.current !== null) cancelAnimationFrame(rafAi.current)
                  rafAi.current = requestAnimationFrame(() => {
                    if (auxPanel === 'monitor') {
                      setMonitorPanelWidth(w)
                    } else if (auxPanel === 'notifications') {
                      setNotificationsPanelWidth(w)
                    } else {
                      setAiPanelWidth(w)
                    }
                    rafAi.current = null
                  })
                }
                const onUp = () => {
                  isDraggingAi.current = false
                  document.body.style.cursor = ''
                  document.body.style.userSelect = ''
                  document.removeEventListener('mousemove', onMove)
                  document.removeEventListener('mouseup', onUp)
                }
                document.addEventListener('mousemove', onMove)
                document.addEventListener('mouseup', onUp)
              }}
            >
              <div className="h-24 w-[3px] rounded-full bg-border transition-colors group-hover:bg-primary/80" />
            </div>
            <div
              style={{ width: auxPanelWidth }}
              className="flex flex-shrink-0 flex-col border-l border-border/40 bg-[hsl(var(--surface)/0.97)] backdrop-blur-xl"
            >
              <Suspense fallback={<div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">Loading AI...</div>}>
                {auxPanel === 'ai' ? (
                  <AiChatPanel
                    settingsRevision={settingsKey}
                    onOpenSettings={() => {
                      setSettingsInitialTab('llm')
                      setSettingsOpen(true)
                    }}
                  />
                ) : auxPanel === 'notifications' ? (
                  <NotificationsPanel
                    onClose={() => setAuxPanel(null)}
                    onOpenSettings={(tab) => {
                      setSettingsInitialTab(tab)
                      setSettingsOpen(true)
                    }}
                  />
                ) : (
                  <SystemMonitorPanel onClose={() => setAuxPanel(null)} />
                )}
              </Suspense>
            </div>
          </>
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
