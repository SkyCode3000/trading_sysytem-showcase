import { Suspense, lazy } from 'react'
import Header from '../components/Header'
import MarketDataController from '../components/MarketDataController'
import WorkspaceFallback from './WorkspaceFallback'

const ChartPanel = lazy(() => import('../components/ChartPanel'))

export default function VisualTestApp() {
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
