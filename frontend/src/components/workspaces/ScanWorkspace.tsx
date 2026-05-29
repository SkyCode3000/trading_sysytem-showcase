import { BarChart3, CalendarClock, History, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '../../lib/cn'
import { useResponsiveLayout } from '../../lib/responsiveLayout'
import {
  readUserSettings,
  updateUserSettings,
  type ScanWorkspaceView,
} from '../../lib/userSettings'
import GridOptimizer from '../GridOptimizer'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../ui/AdaptivePaneTabs'

type ScanWorkspaceProps = {
  scriptId?: string | null
  onSelectScript?: (scriptId: string) => void
  onOpenStudio?: (scriptId?: string | null) => void
  onOpenBots?: () => void
}

export default function ScanWorkspace({
  scriptId,
  onSelectScript,
  onOpenStudio,
  onOpenBots,
}: ScanWorkspaceProps) {
  const layout = useResponsiveLayout()
  const [compactView, setCompactView] = useState<ScanWorkspaceView>(
    () => readUserSettings().scanWorkspace?.view ?? 'results'
  )
  const [resultsTarget, setResultsTarget] = useState<HTMLDivElement | null>(null)
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!layout.isCompact) return
    const timer = window.setTimeout(() => {
      updateUserSettings({
        scanWorkspace: {
          view: compactView,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [compactView, layout.isCompact])

  const compactTabs: AdaptivePaneTabItem<ScanWorkspaceView>[] = [
    { id: 'results', label: 'Results', icon: <BarChart3 size={14} /> },
    { id: 'builder', label: 'Build', icon: <SlidersHorizontal size={14} /> },
    { id: 'history', label: 'History', icon: <History size={14} /> },
    { id: 'schedules', label: 'Plans', icon: <CalendarClock size={14} /> },
  ]
  const showResultsPane = compactView === 'results' || compactView === 'builder'

  if (layout.isCompact) {
    return (
      <main className="flex-1 overflow-y-auto px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex min-h-full flex-col gap-3 overflow-visible">
          <AdaptivePaneTabs
            items={compactTabs}
            value={compactView}
            onChange={setCompactView}
            ariaLabel="Scan panels"
          />

          <div
            className={cn(
              'shell-panel min-h-[calc(100dvh-210px)] flex-col overflow-hidden rounded-lg',
              showResultsPane ? 'flex' : 'hidden',
            )}
          >
            <div ref={setResultsTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
          </div>

          <div
            className={cn(
              'shell-panel min-h-[calc(100dvh-210px)] flex-col overflow-hidden rounded-lg p-3',
              showResultsPane ? 'hidden' : 'flex',
            )}
          >
            <div ref={setHistoryTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
          </div>

          <div className="hidden">
            <GridOptimizer
              embedded
              initialScriptId={scriptId}
              onSelectedScriptChange={onSelectScript}
              resultsPortal={resultsTarget}
              historyPortal={historyTarget}
              preferredView={compactView}
              onOpenStudio={onOpenStudio}
              onCreateBot={onOpenBots}
            />
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full flex-col gap-4 overflow-hidden xl:flex-row">
        <div className="shell-panel flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg p-4 xl:w-[460px] xl:min-w-[420px]">
          <div ref={setHistoryTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        </div>
        <div className="shell-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
          <div ref={setResultsTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        </div>
        <div className="hidden">
          <GridOptimizer
            embedded
            initialScriptId={scriptId}
            onSelectedScriptChange={onSelectScript}
            resultsPortal={resultsTarget}
            historyPortal={historyTarget}
            onOpenStudio={onOpenStudio}
            onCreateBot={onOpenBots}
          />
        </div>
      </div>
    </main>
  )
}
