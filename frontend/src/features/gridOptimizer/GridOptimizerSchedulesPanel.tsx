import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import {
  CalendarClock,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  Power,
  Trash2,
} from 'lucide-react'
import type { OptimizerRunSummary, OptimizerSchedule } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'

interface GridOptimizerSchedulesPanelProps {
  headerAction?: ReactNode
  schedules: OptimizerSchedule[]
  isLoadingSchedules: boolean
  runningScheduleId: string | null
  activeScheduleRunById: Map<string, OptimizerRunSummary>
  historyPortal?: HTMLElement | null
  onEditSchedule: (schedule: OptimizerSchedule) => void
  onToggleEnabled: (schedule: OptimizerSchedule) => void
  onRunNow: (schedule: OptimizerSchedule) => void
  onDeleteSchedule: (schedule: OptimizerSchedule) => void
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (
    range?: { from: number; to: number } | null,
    lookback?: OptimizerSchedule['request_summary']['lookback'] | OptimizerSchedule['request']['lookback']
  ) => string
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
}

const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
  7: 'Sun',
}

const formatCadence = (schedule: OptimizerSchedule) => {
  if (schedule.cadence.type === 'interval') {
    const everyMinutes = schedule.cadence.every_minutes
    if (everyMinutes % 60 === 0) {
      const hours = everyMinutes / 60
      return hours === 1 ? 'Every hour' : `Every ${hours} hours`
    }
    return `Every ${everyMinutes} min`
  }
  const time = `${String(schedule.cadence.hour).padStart(2, '0')}:${String(schedule.cadence.minute).padStart(2, '0')}`
  if (schedule.cadence.type === 'daily') {
    return `Daily · ${time}`
  }
  return `${schedule.cadence.weekdays.map((value) => WEEKDAY_LABELS[value] ?? value).join(', ')} · ${time}`
}

const formatNextRun = (value?: number | null) => {
  if (!value) return 'Paused'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

const formatStageLabel = (stage?: string | null) => {
  switch (stage) {
    case 'resuming':
      return 'Restoring checkpoint'
    case 'compiling_strategy':
      return 'Preparing strategy'
    case 'building_parameter_grid':
      return 'Building parameter grid'
    case 'loading_market_data':
      return 'Loading market data'
    case 'warming_up_gpu':
      return 'Warming up GPU'
    case 'gpu_scanning':
      return 'Scanning on GPU'
    case 'cpu_scanning':
      return 'Scanning on CPU'
    case 'reranking_shortlist':
      return 'Re-ranking shortlist'
    case 'finalizing_results':
      return 'Finalizing results'
    default:
      return 'Working'
  }
}

const ACTIVE_STATUS_STYLES: Record<'queued' | 'running' | 'canceling', string> = {
  queued: 'border-[hsl(var(--tv-amber)/0.34)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]',
  running: 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
  canceling: 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
}

const formatActiveStatusLabel = (status: 'queued' | 'running' | 'canceling') => {
  switch (status) {
    case 'queued':
      return 'Queued'
    case 'running':
      return 'Running'
    case 'canceling':
      return 'Canceling'
  }
}

export default function GridOptimizerSchedulesPanel({
  headerAction,
  schedules,
  isLoadingSchedules,
  runningScheduleId,
  activeScheduleRunById,
  historyPortal,
  onEditSchedule,
  onToggleEnabled,
  onRunNow,
  onDeleteSchedule,
  formatListLabel,
  formatDateRangeLabel,
  formatPresetCount,
  formatDurationMs,
}: GridOptimizerSchedulesPanelProps) {
  const [menuScheduleId, setMenuScheduleId] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const triggerRefs = useRef(new Map<string, HTMLButtonElement>())
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null)

  const updateMenuPosition = useCallback((scheduleId: string) => {
    const trigger = triggerRefs.current.get(scheduleId)
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    const margin = 8
    const menuWidth = 176
    let left = rect.right - menuWidth
    if (left < margin) left = margin
    if (left + menuWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - margin - menuWidth)
    }

    let top = rect.bottom + 8
    const estimatedHeight = 172
    if (top + estimatedHeight > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - estimatedHeight - 8)
    }

    setMenuPosition({ top, left })
  }, [])

  useEffect(() => {
    if (!menuScheduleId) return undefined
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      const trigger = triggerRefs.current.get(menuScheduleId)
      if (trigger?.contains(event.target as Node)) return
      setMenuScheduleId(null)
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuScheduleId(null)
    }
    const handleReposition = () => updateMenuPosition(menuScheduleId)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [menuScheduleId, updateMenuPosition])

  useLayoutEffect(() => {
    if (!menuScheduleId) return
    updateMenuPosition(menuScheduleId)
  }, [menuScheduleId, schedules, updateMenuPosition])

  useEffect(() => {
    if (schedules.length === 0 && menuScheduleId) {
      setMenuScheduleId(null)
      setMenuPosition(null)
    }
  }, [menuScheduleId, schedules.length])

  const panel = (
    <Panel
      className={cn(
        'flex flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none',
        historyPortal ? 'h-full min-h-0 rounded-none border-0 bg-transparent shadow-none' : '',
      )}
    >
      <PanelHeader className={cn('px-4 py-3', historyPortal ? 'border-b border-border/55 bg-transparent px-0 pb-3 pt-0' : '')}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock size={16} className="text-muted-foreground" />
            <PanelTitle>Schedules</PanelTitle>
          </div>
          <div className="flex items-center gap-3">
            {isLoadingSchedules && <span className="text-xs text-muted-foreground">Loading...</span>}
            {headerAction}
          </div>
        </div>
      </PanelHeader>

      {schedules.length === 0 ? (
        <PanelContent className="text-sm text-muted-foreground">No schedules yet.</PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {schedules.map((schedule) => {
            const activeRun = activeScheduleRunById.get(schedule.id) ?? null
            const activeStatus =
              activeRun && (activeRun.status === 'queued' || activeRun.status === 'running' || activeRun.status === 'canceling')
                ? activeRun.status
                : null
            const isRunningNow = runningScheduleId === schedule.id || activeStatus != null
            const cardTone = activeStatus
              ? activeStatus === 'running'
                ? 'border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.2)]'
                : activeStatus === 'queued'
                  ? 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--surface-soft)/0.18)]'
                  : 'border-[hsl(var(--tv-red)/0.22)] bg-[hsl(var(--surface-soft)/0.16)]'
              : schedule.enabled
                ? 'border-border/65 bg-[hsl(var(--surface-soft)/0.12)]'
                : 'border-border/55 bg-[hsl(var(--surface-soft)/0.1)] opacity-85'
            return (
              <div
                key={schedule.id}
                className={cn('rounded-[18px] border px-3.5 py-3', cardTone)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                          schedule.enabled
                            ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                            : 'border-border/75 bg-[hsl(var(--surface-soft)/0.25)] text-muted-foreground'
                        )}
                      >
                        {schedule.enabled ? 'Enabled' : 'Paused'}
                      </span>
                      {activeStatus ? (
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                            ACTIVE_STATUS_STYLES[activeStatus]
                          )}
                        >
                          {formatActiveStatusLabel(activeStatus)}
                        </span>
                      ) : null}
                      <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                        {formatCadence(schedule)}
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-[15px] font-semibold text-foreground">
                      {schedule.name}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {activeStatus ? `Active now · ${formatActiveStatusLabel(activeStatus).toLowerCase()}` : `Next run ${formatNextRun(schedule.next_run_at)}`}
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      type="button"
                      aria-label="Schedule actions"
                      ref={(node) => {
                        if (node) triggerRefs.current.set(schedule.id, node)
                        else triggerRefs.current.delete(schedule.id)
                      }}
                      onClick={() => {
                        setMenuScheduleId((prev) => {
                          if (prev === schedule.id) {
                            setMenuPosition(null)
                            return null
                          }
                          window.setTimeout(() => updateMenuPosition(schedule.id), 0)
                          return schedule.id
                        })
                      }}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground transition hover:border-primary/18 hover:text-foreground"
                    >
                      {isRunningNow ? <Loader2 size={15} className="animate-spin" /> : <MoreHorizontal size={15} />}
                    </button>
                  </div>
                </div>

                {activeRun ? (
                  <div className="mt-2.5 rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-2.5">
                    <div className="flex items-center justify-between gap-3 text-xs">
                      <span className="text-muted-foreground">
                        {activeStatus === 'queued' ? 'Queued run' : 'Active run'}
                      </span>
                      <span className="font-medium text-foreground">
                        {activeStatus === 'queued'
                          ? activeRun.queue_position != null
                            ? `Queue ${activeRun.queue_position}`
                            : 'Waiting in queue'
                          : formatStageLabel(activeRun.stage)}
                      </span>
                    </div>

                    {activeRun.message ? (
                      <div className="mt-1 text-[11px] text-muted-foreground">{activeRun.message}</div>
                    ) : null}

                    {typeof activeRun.progress === 'number' && Number.isFinite(activeRun.progress) ? (
                      <>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]">
                          <div
                            className={cn(
                              'h-full rounded-full',
                              activeStatus === 'queued'
                                ? 'bg-[linear-gradient(90deg,hsl(var(--tv-amber)),hsl(var(--tv-amber)/0.7))]'
                                : activeStatus === 'canceling'
                                  ? 'bg-[linear-gradient(90deg,hsl(var(--tv-red)),hsl(var(--tv-red)/0.7))]'
                                  : 'bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))]'
                            )}
                            style={{
                              width: `${Math.max(0, Math.min(100, activeRun.progress * 100))}%`,
                            }}
                          />
                        </div>
                        <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                          <span>
                            {activeRun.processed_configs != null && activeRun.total_configs != null
                              ? `${formatPresetCount(activeRun.processed_configs)} / ${formatPresetCount(activeRun.total_configs)}`
                              : 'Progress available'}
                          </span>
                          <span className="font-medium text-foreground">
                            {(activeRun.progress * 100).toFixed(activeRun.progress >= 0.1 ? 1 : 2)}%
                          </span>
                        </div>
                      </>
                    ) : null}

                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      {activeRun.eta_ms != null ? (
                        <span>
                          ETA <span className="font-medium text-foreground">{formatDurationMs(activeRun.eta_ms)}</span>
                        </span>
                      ) : null}
                      {activeRun.total_configs != null ? (
                        <span>
                          Configs <span className="font-medium text-foreground">{formatPresetCount(activeRun.total_configs)}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <div className="mt-3 grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="uppercase tracking-[0.14em] text-muted-foreground">Pairs</span>
                    <span className="truncate font-medium text-foreground">
                      {formatListLabel(schedule.request_summary.symbols, 'Not set')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="uppercase tracking-[0.14em] text-muted-foreground">Frames</span>
                    <span className="truncate font-medium text-foreground">
                      {formatListLabel(schedule.request_summary.timeframes, 'Not set')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="uppercase tracking-[0.14em] text-muted-foreground">Mode</span>
                    <span className="truncate font-medium text-foreground">
                      {schedule.request_summary.execution_mode}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="uppercase tracking-[0.14em] text-muted-foreground">Sort</span>
                    <span className="truncate font-medium text-foreground">
                      {schedule.request_summary.sort_by}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 sm:col-span-2">
                    <span className="uppercase tracking-[0.14em] text-muted-foreground">Range</span>
                    <span className="truncate font-medium text-foreground">
                      {formatDateRangeLabel(
                        schedule.request_summary.range,
                        schedule.request_summary.lookback ?? schedule.request.lookback
                      )}
                    </span>
                  </div>
                  {schedule.last_error ? (
                    <div className="sm:col-span-2 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-[11px] text-[hsl(var(--tv-red))]">
                      {schedule.last_error}
                    </div>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )

  const activeMenuSchedule = menuScheduleId
    ? schedules.find((schedule) => schedule.id === menuScheduleId) ?? null
    : null

  const menu =
    activeMenuSchedule && menuPosition
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: menuPosition.top,
              left: menuPosition.left,
              width: 176,
              zIndex: 90,
            }}
            className="rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]"
          >
            <button
              type="button"
              onClick={() => {
                setMenuScheduleId(null)
                setMenuPosition(null)
                onEditSchedule(activeMenuSchedule)
              }}
              className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
            >
              <Pencil size={14} className="text-muted-foreground" />
              Edit schedule
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuScheduleId(null)
                setMenuPosition(null)
                onRunNow(activeMenuSchedule)
              }}
              className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
            >
              <Play size={14} className="text-muted-foreground" />
              Run now
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuScheduleId(null)
                setMenuPosition(null)
                onToggleEnabled(activeMenuSchedule)
              }}
              className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
            >
              <Power size={14} className="text-muted-foreground" />
              {activeMenuSchedule.enabled ? 'Pause schedule' : 'Resume schedule'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuScheduleId(null)
                setMenuPosition(null)
                onDeleteSchedule(activeMenuSchedule)
              }}
              className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
            >
              <Trash2 size={14} />
              Delete schedule
            </button>
          </div>,
          document.body,
        )
      : null

  return (
    <>
      {historyPortal ? createPortal(panel, historyPortal) : panel}
      {menu}
    </>
  )
}
