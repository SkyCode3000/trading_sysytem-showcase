import { Suspense, lazy } from 'react'
import { X } from 'lucide-react'
import type { SettingsTab } from '../components/SettingsModal'
import type { AuxPanel } from '../lib/userSettings'
import { cn } from '../lib/cn'

const AiChatPanel = lazy(() => import('../components/AiChatPanel'))
const NotificationsPanel = lazy(() => import('../components/NotificationsPanel'))
const SystemMonitorPanel = lazy(() => import('../components/SystemMonitorPanel'))

type AuxPanelMode = 'docked' | 'overlay'

type AuxPanelHostProps = {
  auxPanel: NonNullable<AuxPanel>
  mode?: AuxPanelMode
  panelWidth: number
  settingsRevision: number
  onClose: () => void
  onOpenSettings: (tab: SettingsTab) => void
  onStartResize: () => void
}

export default function AuxPanelHost({
  auxPanel,
  mode = 'docked',
  panelWidth,
  settingsRevision,
  onClose,
  onOpenSettings,
  onStartResize,
}: AuxPanelHostProps) {
  const isOverlay = mode === 'overlay'
  const panel = (
    <div
      style={{ width: isOverlay ? `min(${panelWidth}px, calc(100vw - 1rem))` : panelWidth }}
      className={cn(
        'flex min-h-0 flex-col border-l border-border/40 bg-[hsl(var(--surface)/0.97)] backdrop-blur-xl',
        isOverlay
          ? 'h-[calc(100dvh-1rem)] max-h-[calc(100dvh-1rem)] overflow-hidden rounded-l-lg border border-border/70 shadow-[0_24px_70px_hsl(var(--shadow)/0.42)]'
          : 'mb-4 flex-shrink-0',
      )}
    >
      {isOverlay ? (
        <div className="flex h-12 shrink-0 items-center justify-end border-b border-border/60 px-3">
          <button
            type="button"
            onClick={onClose}
            title="Close panel"
            aria-label="Close panel"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.56)] text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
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
    </div>
  )

  if (isOverlay) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-[hsl(var(--shadow)/0.58)] p-2 backdrop-blur-sm">
        <button
          type="button"
          className="absolute inset-0 cursor-default"
          aria-label="Close panel overlay"
          onClick={onClose}
        />
        <div className="relative z-10 flex min-h-0">{panel}</div>
      </div>
    )
  }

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
      {panel}
    </>
  )
}
