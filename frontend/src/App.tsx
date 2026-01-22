import { useEffect, useState } from 'react'
import { useAppStore } from './store/appStore'
import { shallow } from 'zustand/shallow'
import { useAuthStore } from './store/authStore'
import { useThemeStore } from './store/themeStore'
import Header from './components/Header'
import AuthScreen from './components/AuthScreen'
import WorkspaceTabs from './components/WorkspaceTabs'
import MarketDataController from './components/MarketDataController'
import AppEventsController from './components/AppEventsController'
import EditorWorkspace from './components/workspaces/EditorWorkspace'
import OptimizerWorkspace from './components/workspaces/OptimizerWorkspace'
import BotsWorkspace from './components/workspaces/BotsWorkspace'
import ChartPanel from './components/ChartPanel'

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
  
  // Visual test mode - show only chart when ?visualtest=1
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
      <div className="h-screen w-screen bg-background flex flex-col">
        <MarketDataController />
        <Header />
        <div className="flex-1 min-h-0">
          <ChartPanel />
        </div>
      </div>
    )
  }

  if (!isReady) {
    return (
      <div className="h-screen w-screen bg-background flex items-center justify-center text-muted-foreground text-sm">
        Loading...
      </div>
    )
  }

  if (!user) {
    return <AuthScreen />
  }

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <Header />
      {error && (
        <div
          className="border-b border-border bg-destructive/10 text-destructive text-xs px-4 py-2 flex items-center justify-between"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-xs px-2 py-1 rounded bg-destructive/20 hover:bg-destructive/30"
          >
            Dismiss
          </button>
        </div>
      )}
      <MarketDataController />
      <AppEventsController />

      <WorkspaceTabs activeTab={activeTab} onChange={setActiveTab} />

      {activeTab === 'editor' && <EditorWorkspace />}
      {activeTab === 'optimizer' && <OptimizerWorkspace />}
      {activeTab === 'bots' && <BotsWorkspace />}
      
      {/* Loading overlay */}
      {isLoading && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-secondary px-5 py-3 rounded-lg flex items-center gap-3 text-sm">
            <div className="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full" />
            <span>Running backtest...</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
