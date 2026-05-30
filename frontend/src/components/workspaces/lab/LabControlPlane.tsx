import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Activity, HeartPulse, Sparkles } from 'lucide-react'
import type { OptimizerSchedule } from '../../../lib/api'
import { api } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { useGlobalErrorBridge } from '../../../lib/useGlobalErrorBridge'
import { useAppEventsStore } from '../../../store/appEventsStore'
import GridOptimizerControlPanel from '../../../features/gridOptimizer/GridOptimizerControlPanel'
import GridOptimizerHealthPanel from '../../../features/gridOptimizer/GridOptimizerHealthPanel'
import useGridOptimizerHealthMonitor from '../../../features/gridOptimizer/useGridOptimizerHealthMonitor'
import Button from '../../ui/Button'

type LabControlView = 'control' | 'health'

type LabControlPlaneProps = {
  onOpenScan?: () => void
}

export default function LabControlPlane({ onOpenScan }: LabControlPlaneProps) {
  const [activeView, setActiveView] = useState<LabControlView>('control')
  const [schedules, setSchedules] = useState<OptimizerSchedule[]>([])
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false)
  const [runningScheduleId, setRunningScheduleId] = useState<string | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const lastScheduleRefreshKeyRef = useRef<string | null>(null)
  const lastOptimizerUpdate = useAppEventsStore((state) => state.lastOptimizerUpdate)
  const refreshToken =
    lastOptimizerUpdate?.status === 'completed'
      ? `${lastOptimizerUpdate.run_id}:${lastOptimizerUpdate.status}`
      : null
  const healthMonitor = useGridOptimizerHealthMonitor(refreshToken)
  useGlobalErrorBridge(scheduleError, () => setScheduleError(null))
  useGlobalErrorBridge(healthMonitor.error)

  const loadSchedules = useCallback(async () => {
    setIsLoadingSchedules(true)
    setScheduleError(null)
    try {
      const response = await api.optimizerListSchedules()
      setSchedules(response.schedules)
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : 'Failed to load scan plans')
    } finally {
      setIsLoadingSchedules(false)
    }
  }, [])

  useEffect(() => {
    void loadSchedules()
  }, [loadSchedules])

  useEffect(() => {
    if (
      !lastOptimizerUpdate ||
      lastOptimizerUpdate.trigger_source !== 'scheduled' ||
      !lastOptimizerUpdate.schedule_id
    ) {
      return
    }

    if (
      lastOptimizerUpdate.status !== 'queued' &&
      lastOptimizerUpdate.status !== 'completed' &&
      lastOptimizerUpdate.status !== 'failed' &&
      lastOptimizerUpdate.status !== 'canceled'
    ) {
      return
    }

    const refreshKey = `${lastOptimizerUpdate.run_id}:${lastOptimizerUpdate.status}`
    if (lastScheduleRefreshKeyRef.current === refreshKey) return
    lastScheduleRefreshKeyRef.current = refreshKey
    void loadSchedules()
  }, [lastOptimizerUpdate, loadSchedules])

  const refreshAll = useCallback(() => {
    void healthMonitor.refresh()
    void loadSchedules()
  }, [healthMonitor, loadSchedules])

  const runScheduleNow = useCallback(
    async (schedule: OptimizerSchedule) => {
      setRunningScheduleId(schedule.id)
      setScheduleError(null)
      try {
        await api.optimizerRunScheduleNow(schedule.id)
        await loadSchedules()
        void healthMonitor.refresh()
      } catch (err) {
        setScheduleError(err instanceof Error ? err.message : 'Failed to start scan plan')
      } finally {
        setRunningScheduleId(null)
      }
    },
    [healthMonitor, loadSchedules],
  )

  const openScan = useCallback(() => {
    onOpenScan?.()
  }, [onOpenScan])

  const isLoading = isLoadingSchedules || healthMonitor.isLoading || runningScheduleId !== null
  const tabs = useMemo(
    () => [
      { id: 'control' as const, label: 'Control', icon: Sparkles },
      { id: 'health' as const, label: 'Health', icon: HeartPulse },
    ],
    [],
  )

  return (
    <section className="shell-panel rounded-lg p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="section-kicker">Lab control plane</div>
          <h2 className="mt-1 text-base font-semibold text-foreground">
            Strategy decisions and health
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.38)] p-1">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const active = activeView === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveView(tab.id)}
                  className={cn(
                    'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition',
                    active
                      ? 'bg-[hsl(var(--surface-soft)/0.92)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.58)] hover:text-foreground',
                  )}
                >
                  <Icon size={13} className={active ? 'text-[hsl(var(--primary)/0.92)]' : undefined} />
                  {tab.label}
                </button>
              )
            })}
          </div>
          <Button size="sm" variant="ghost" onClick={openScan}>
            <Activity size={14} />
            Open Scan
          </Button>
        </div>
      </div>

      <div className="min-h-[620px]">
        {activeView === 'control' ? (
          <GridOptimizerControlPanel
            snapshots={healthMonitor.snapshots}
            schedules={schedules}
            policies={healthMonitor.policies}
            actions={healthMonitor.actions}
            bots={healthMonitor.bots}
            isLoading={isLoading}
            error={null}
            onRefresh={refreshAll}
            onOpenNewRun={openScan}
            onOpenNewSchedule={openScan}
            onOpenDiagnostics={() => setActiveView('health')}
            onRunSchedule={(schedule) => void runScheduleNow(schedule)}
            onSelectRun={openScan}
          />
        ) : (
          <GridOptimizerHealthPanel
            snapshots={healthMonitor.snapshots}
            policies={healthMonitor.policies}
            actions={healthMonitor.actions}
            schedules={schedules}
            bots={healthMonitor.bots}
            isLoading={isLoading}
            isSavingPolicy={healthMonitor.isSavingPolicy}
            error={null}
            onRefresh={refreshAll}
            onSavePolicy={healthMonitor.savePolicy}
            onBackToControl={() => setActiveView('control')}
            onRunSchedule={(schedule) => void runScheduleNow(schedule)}
            onSelectRun={openScan}
          />
        )}
      </div>
    </section>
  )
}
