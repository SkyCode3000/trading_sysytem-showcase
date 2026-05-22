import { Activity, ChevronRight, Cpu, Gauge, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  readUserSettings,
  updateUserSettings,
  type SystemMonitorTab,
} from '../lib/userSettings'
import { useI18n } from '../i18n'
import PerformanceTab from './systemMonitor/PerformanceTab'
import SystemTab from './systemMonitor/SystemTab'
import { formatUpdatedAgo } from './systemMonitor/monitorFormatting'
import { useSystemMonitorFeed } from './systemMonitor/useSystemMonitorFeed'

type SystemMonitorPanelProps = {
  onClose?: () => void
}

const initialSystemMonitorSettings = readUserSettings().systemMonitor

const TABS: { id: SystemMonitorTab; labelKey: 'monitor.performance' | 'monitor.system'; icon: LucideIcon }[] = [
  { id: 'performance', labelKey: 'monitor.performance', icon: Gauge },
  { id: 'system', labelKey: 'monitor.system', icon: Cpu },
]

export default function SystemMonitorPanel({ onClose }: SystemMonitorPanelProps) {
  const { t } = useI18n()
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
    if (!latest?.timestamp) return connected ? t('monitor.collecting') : t('monitor.waiting')
    return formatUpdatedAgo(latest.timestamp, now)
  }, [connected, latest?.timestamp, now, t])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-shrink-0 items-center gap-3 border-b border-border/50 px-3 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] text-primary/90">
          <Activity size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-foreground">{t('monitor.title')}</div>
        </div>
        <div
          className={`rounded-full border px-2.5 py-[5px] text-[10px] font-semibold uppercase tracking-[0.14em] ${
            connected
              ? 'border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
              : 'border-border/60 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground'
          }`}
        >
          {liveLabel}
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t('monitor.hide')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground transition-all hover:border-primary/18 hover:text-foreground"
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 border-b border-border/40 px-3 py-2">
        <div className="flex flex-1 items-center gap-1 rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] p-0.5">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all ${
                  isActive
                    ? 'bg-[hsl(var(--background)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]'
                    : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.58)] hover:text-foreground'
                }`}
              >
                <Icon size={14} />
                <span>{t(tab.labelKey)}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div data-testid="system-monitor-scroll" className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="rounded-[16px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : null}

        {!snapshot && !latest ? (
          <div className="flex h-full min-h-[220px] items-center justify-center">
            <div className="rounded-[18px] border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[14px] bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--tv-blue)/0.12))] text-primary">
                <ChevronRight size={22} />
              </div>
              <div className="mt-3 text-sm font-semibold text-foreground">{t('monitor.waitingForData')}</div>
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
