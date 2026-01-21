import ChartPanel from '../ChartPanel'
import BottomPanel from '../BottomPanel'
import LeftToolbar from '../LeftToolbar'
import WatchlistPanel from '../WatchlistPanel'

export default function EditorWorkspace() {
  return (
    <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      <div className="hidden lg:flex">
        <LeftToolbar />
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 min-h-0 h-full">
          <ChartPanel />
        </div>
        <div className="h-64 lg:h-80 border-t border-border">
          <BottomPanel />
        </div>
      </div>
      <div className="hidden lg:flex">
        <WatchlistPanel />
      </div>
    </main>
  )
}
