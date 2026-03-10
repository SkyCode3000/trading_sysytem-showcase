import { useEffect, useState } from 'react'
import { shallow } from 'zustand/shallow'
import Header from './components/Header'
import ChartPanel from './components/ChartPanel'
import AppEventsController from './components/AppEventsController'
import AuthScreen from './components/AuthScreen'
import GlobalStatusBar from './components/GlobalStatusBar'
import MarketDataController from './components/MarketDataController'
import BotsWorkspace from './components/workspaces/BotsWorkspace'
import EditorWorkspace from './components/workspaces/EditorWorkspace'
import OptimizerWorkspace from './components/workspaces/OptimizerWorkspace'
import { useAuthStore } from './store/authStore'
import { useAppStore } from './store/appStore'
import { useThemeStore } from './store/themeStore'

function App() {
  const { isLoading, error, setError } = useAppStore(
    (state) => ({
      isLoading: state.isLoading,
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

  if (isVisualTestMode) {
    return (
      <div className="app-shell h-screen w-screen flex flex-col">
        <MarketDataController />
        <Header activeTab="editor" onTabChange={() => {}} />
        <GlobalStatusBar />
        <div className="flex-1 min-h-0 px-4 pb-4">
          <div className="shell-panel h-full overflow-hidden rounded-[28px]">
            <ChartPanel />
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
    return <AuthScreen />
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
      <MarketDataController />
      <AppEventsController />

      {activeTab === 'editor' && <EditorWorkspace />}
      {activeTab === 'optimizer' && (
        <OptimizerWorkspace
          onOpenStudio={() => setActiveTab('editor')}
          onOpenBots={() => setActiveTab('bots')}
        />
      )}
      {activeTab === 'bots' && <BotsWorkspace />}

      {isLoading && (
        <div className="fixed bottom-4 right-4 z-50 pointer-events-none">
          <div className="shell-panel rounded-2xl px-4 py-3 text-sm">
            <div className="flex items-center gap-3">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary/40 border-t-primary" />
              <div className="flex flex-col">
                <span className="text-sm font-medium text-foreground">Processing strategy</span>
                <span className="text-xs text-muted-foreground">Compiling and running backtest...</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
