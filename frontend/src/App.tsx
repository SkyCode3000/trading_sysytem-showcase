import { useEffect, useState } from 'react'
import { useAppStore } from './store/appStore'
import { useAuthStore } from './store/authStore'
import { useThemeStore } from './store/themeStore'
import Header from './components/Header'
import AuthScreen from './components/AuthScreen'
import WorkspaceTabs from './components/WorkspaceTabs'
import MarketDataController from './components/MarketDataController'
import EditorWorkspace from './components/workspaces/EditorWorkspace'
import OptimizerWorkspace from './components/workspaces/OptimizerWorkspace'
import BotsWorkspace from './components/workspaces/BotsWorkspace'
import ChartPanel from './components/ChartPanel'

function App() {
  const { isLoading } = useAppStore()
  const { isReady, user, initialize } = useAuthStore()
  const { initialize: initializeTheme } = useThemeStore()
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
      <div className="h-screen w-screen bg-background">
        <MarketDataController />
        <Header />
        <div className="flex-1 h-[calc(100vh-48px)]">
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
      <MarketDataController />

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
