import { useAppStore } from './store/appStore'
import Header from './components/Header'
import ChartPanel from './components/ChartPanel'
import BottomPanel from './components/BottomPanel'
import LeftToolbar from './components/LeftToolbar'
import WatchlistPanel from './components/WatchlistPanel'
import MarketDataController from './components/MarketDataController'

function App() {
  const { isLoading } = useAppStore()
  
  // Visual test mode - show only chart when ?visualtest=1
  const params = new URLSearchParams(window.location.search)
  const isVisualTestMode = params.get('visualtest') === '1'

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

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <Header />
      <MarketDataController />
      
      <main className="flex-1 flex overflow-hidden">
        <LeftToolbar />
        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 min-h-0 h-full">
            <ChartPanel />
          </div>
          <div className="h-80 border-t border-border">
            <BottomPanel />
          </div>
        </div>
        <WatchlistPanel />
      </main>
      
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
