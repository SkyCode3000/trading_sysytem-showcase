import { useAppStore } from './store/appStore'
import Header from './components/Header'
import EditorPanel from './components/EditorPanel'
import ChartPanel from './components/ChartPanel'
import ResultsPanel from './components/ResultsPanel'

function App() {
  const { isLoading } = useAppStore()

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      <Header />
      
      <main className="flex-1 flex overflow-hidden">
        {/* Left: Editor */}
        <div className="w-1/3 min-w-[400px] border-r border-border flex flex-col">
          <EditorPanel />
        </div>
        
        {/* Right: Chart */}
        <div className="flex-1 flex flex-col">
          <ChartPanel />
        </div>
      </main>
      
      {/* Bottom: Results */}
      <div className="h-64 border-t border-border">
        <ResultsPanel />
      </div>
      
      {/* Loading overlay */}
      {isLoading && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-secondary p-6 rounded-lg flex items-center gap-3">
            <div className="animate-spin h-5 w-5 border-2 border-primary border-t-transparent rounded-full" />
            <span>Running backtest...</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
