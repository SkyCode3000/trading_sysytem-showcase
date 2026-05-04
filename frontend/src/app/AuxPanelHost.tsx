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
        className="group flex h-full w-4 flex-shrink-0 cursor-col-resize items-center justify-center"
        onMouseDown={onStartResize}
      >
        <div className="h-24 w-[3px] rounded-full bg-border transition-colors group-hover:bg-primary/80" />
      </div>
      <div
        style={{ width: panelWidth }}
        className="flex flex-shrink-0 flex-col border-l border-border/40 bg-[hsl(var(--surface)/0.97)] backdrop-blur-xl"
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
