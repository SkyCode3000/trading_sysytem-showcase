import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import Header from './components/Header'
import AppEventsController from './components/AppEventsController'
import GlobalStatusBar from './components/GlobalStatusBar'
import MarketDataController from './components/MarketDataController'
import { useAuthStore } from './store/authStore'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'

const AuthScreen = lazy(() => import('./components/AuthScreen'))
const ChartPanel = lazy(() => import('./components/ChartPanel'))
const EditorWorkspace = lazy(() => import('./components/workspaces/EditorWorkspace'))
const OptimizerWorkspace = lazy(() => import('./components/workspaces/OptimizerWorkspace'))
const BotsWorkspace = lazy(() => import('./components/workspaces/BotsWorkspace'))

const WorkspaceFallback = () => (
  <div className="flex-1 min-h-0 px-4 pb-4">
    <div className="shell-panel flex h-full items-center justify-center rounded-[28px]">
      <div className="text-center">
        <div className="section-kicker mb-3">Loading module</div>
        <div className="text-lg font-semibold text-foreground">Preparing workspace...</div>
        <div className="mt-2 text-sm text-muted-foreground">
          Loading charts, panels and controls.
        </div>
      </div>
    </div>
  </div>
)

function App() {
  const { isLoading, runMode, runStartedAt, runBarsCount, error, setError } = useAppStore(
    (state) => ({
      isLoading: state.isLoading,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
      runBarsCount: state.runBarsCount,
      error: state.error,
      setError: state.setError,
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
  const [activeTab, setActiveTab] = useState<'editor' | 'optimizer' | 'bots'>('editor')
  const [now, setNow] = useState(() => Date.now())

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

  const loadingUi = useMemo(() => {
    if (!isLoading) {
      return {
        label: '',
        detail: '',
        progress: 0,
        elapsedSec: 0,
        barsLabel: '',
      }
    }
    const startedAt = runStartedAt ?? now
    const elapsedMs = Math.max(0, now - startedAt)
    const elapsedSec = elapsedMs / 1000
    const isFull = runMode === 'loaded'
    const expectedMs = isFull ? 45000 : 8000
    const softCap = isFull ? 96 : 92
    const rawProgress = expectedMs > 0 ? (elapsedMs / expectedMs) * softCap : 0
    return {
      label: isFull ? 'Full recalculate' : 'Quick backtest',
      detail: isFull
        ? 'Running full recalculate on loaded history...'
        : 'Running quick compile/backtest...',
      progress: Math.max(6, Math.min(softCap, rawProgress)),
      elapsedSec,
      barsLabel: typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : '',
    }
  }, [isLoading, now, runBarsCount, runMode, runStartedAt])

  if (isVisualTestMode) {
    return (
      <div className="app-shell h-screen w-screen flex flex-col">
        <MarketDataController />
        <Header activeTab="editor" onTabChange={() => {}} />
        <GlobalStatusBar />
        <div className="flex-1 min-h-0 px-4 pb-4">
          <div className="shell-panel h-full overflow-hidden rounded-[28px]">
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
        <div className="shell-panel rounded-[28px] px-8 py-6 text-center">
          <div className="section-kicker mb-3">Booting workspace</div>
          <div className="text-lg font-semibold text-foreground">Loading trading terminal...</div>
          <div className="mt-2 text-sm text-muted-foreground">
            Preparing strategies, theme and market context.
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
      <Header activeTab={activeTab} onTabChange={setActiveTab} />
      <GlobalStatusBar />
      {error && (
        <div
          className="mx-4 mt-1 flex items-center justify-between rounded-2xl border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-xs text-destructive shadow-[0_12px_30px_hsl(var(--shadow)/0.18)]"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded-full border border-[hsl(var(--tv-red)/0.35)] px-3 py-1 text-[11px] font-medium text-destructive transition hover:bg-[hsl(var(--tv-red)/0.18)]"
          >
            Close
          </button>
        </div>
      )}
      {activeTab !== 'bots' && <MarketDataController />}
      {activeTab !== 'editor' && <AppEventsController />}

      <Suspense fallback={<WorkspaceFallback />}>
        {activeTab === 'editor' && <EditorWorkspace />}
        {activeTab === 'optimizer' && (
          <OptimizerWorkspace
            onOpenStudio={() => setActiveTab('editor')}
            onOpenBots={() => setActiveTab('bots')}
          />
        )}
        {activeTab === 'bots' && <BotsWorkspace />}
      </Suspense>

      {isLoading && (
        <div className="fixed bottom-4 right-4 z-50 pointer-events-none">
          <div className="shell-panel w-[320px] rounded-2xl px-4 py-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary/40 border-t-primary" />
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">{loadingUi.label}</span>
                  <span className="text-xs text-muted-foreground">{loadingUi.detail}</span>
                </div>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">
                {loadingUi.barsLabel ? `${loadingUi.barsLabel} • ` : ''}
                {loadingUi.elapsedSec.toFixed(1)}s
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.9)]">
              <div
                className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))] transition-[width] duration-200"
                style={{ width: `${loadingUi.progress}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
