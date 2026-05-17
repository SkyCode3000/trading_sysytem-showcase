import { Suspense, lazy } from 'react'
import type { SettingsTab } from '../components/SettingsModal'
import type { AuxPanel } from '../lib/userSettings'

const AiChatPanel = lazy(() => import('../components/AiChatPanel'))
const NotificationsPanel = lazy(() => import('../components/NotificationsPanel'))
const SystemMonitorPanel = lazy(() => import('../components/SystemMonitorPanel'))

type AuxPanelHostProps = {
  auxPanel: NonNullable<AuxPanel>
  panelWidth: number
  settingsRevision: number
  onClose: () => void
  onOpenSettings: (tab: SettingsTab) => void
  onStartResize: () => void
}

export default function AuxPanelHost({
  auxPanel,
  panelWidth,
  settingsRevision,
  onClose,
  onOpenSettings,
  onStartResize,
}: AuxPanelHostProps) {
  return (
    <>
      <div
        className="group relative z-20 h-full w-0 flex-shrink-0"
        onMouseDown={onStartResize}
      >
        <div data-testid="aux-panel-resize-handle" className="absolute inset-y-0 -left-2 w-4 cursor-col-resize">
          <div className="absolute left-1/2 top-1/2 h-24 w-px -translate-y-1/2 rounded-full bg-border/80 transition-colors group-hover:bg-primary/80" />
        </div>
      </div>
      <div
        style={{ width: panelWidth }}
        className="mb-4 flex min-h-0 flex-shrink-0 flex-col border-l border-border/40 bg-[hsl(var(--surface)/0.97)] backdrop-blur-xl"
      >
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
              Loading panel...
            </div>
          }
        >
          {auxPanel === 'ai' ? (
            <AiChatPanel
              settingsRevision={settingsRevision}
              onOpenSettings={() => onOpenSettings('llm')}
            />
          ) : auxPanel === 'notifications' ? (
            <NotificationsPanel
              onClose={onClose}
              onOpenSettings={onOpenSettings}
            />
          ) : (
            <SystemMonitorPanel onClose={onClose} />
          )}
        </Suspense>
      </div>
    </>
  )
}
