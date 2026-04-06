import { Activity, ChevronRight, Cpu, Gauge, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  readUserSettings,
  updateUserSettings,
  type SystemMonitorTab,
} from '../lib/userSettings'
import PerformanceTab from './systemMonitor/PerformanceTab'
import SystemTab from './systemMonitor/SystemTab'
import { formatUpdatedAgo } from './systemMonitor/monitorFormatting'
import { useSystemMonitorFeed } from './systemMonitor/useSystemMonitorFeed'

type SystemMonitorPanelProps = {
  onClose?: () => void
}

const initialSystemMonitorSettings = readUserSettings().systemMonitor

const TABS: { id: SystemMonitorTab; label: string; icon: LucideIcon }[] = [
  { id: 'performance', label: 'Performance', icon: Gauge },
  { id: 'system', label: 'System', icon: Cpu },
]

export default function SystemMonitorPanel({ onClose }: SystemMonitorPanelProps) {
  const [activeTab, setActiveTab] = useState<SystemMonitorTab>(
    () => initialSystemMonitorSettings?.activeTab ?? 'performance'
  )
  const [now, setNow] = useState(() => Date.now())
  const { connected, error, snapshot, latest, history } = useSystemMonitorFeed()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    updateUserSettings({
      systemMonitor: {
        activeTab,
      },
    })
  }, [activeTab])

  const liveLabel = useMemo(() => {
    if (!latest?.timestamp) return connected ? 'Collecting...' : 'Waiting'
    return formatUpdatedAgo(latest.timestamp, now)
  }, [connected, latest?.timestamp, now])

  const headerSubtitle = snapshot
    ? `${snapshot.interval_ms} ms cadence • ${snapshot.max_points} point buffer`
    : 'High-frequency system telemetry'

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-shrink-0 items-center gap-3 border-b border-border/50 px-3 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground shadow-[0_10px_22px_hsl(var(--shadow)/0.18)]">
          <Activity size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-foreground">System Monitor</div>
          <div className="truncate text-[11px] text-muted-foreground">{headerSubtitle}</div>
        </div>
        <div
          className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] ${
            connected
              ? 'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]'
              : 'border-border/60 bg-[hsl(var(--surface-soft)/0.5)] text-muted-foreground'
          }`}
        >
          {liveLabel}
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Hide monitor"
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground transition-all hover:border-primary/25 hover:text-foreground"
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 border-b border-border/40 px-3 py-3">
        <div className="flex flex-1 items-center gap-1 rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] p-1">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground shadow-[0_10px_22px_hsl(var(--shadow)/0.16)]'
                    : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.85)] hover:text-foreground'
                }`}
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="rounded-[24px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : null}

        {!snapshot && !latest ? (
          <div className="flex h-full min-h-[220px] items-center justify-center">
            <div className="rounded-[24px] border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--tv-blue)/0.12))] text-primary">
                <ChevronRight size={22} />
              </div>
              <div className="mt-3 text-sm font-semibold text-foreground">Starting live monitor</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Rust sampler is attaching to the existing websocket gateway.
              </div>
            </div>
          </div>
        ) : activeTab === 'performance' ? (
          <PerformanceTab info={snapshot?.info ?? null} latest={latest} history={history} />
        ) : (
          <SystemTab info={snapshot?.info ?? null} latest={latest} />
        )}
      </div>
    </div>
  )
}
