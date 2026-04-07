import { createPortal } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import {
  CalendarClock,
  Loader2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Power,
  Trash2,
} from 'lucide-react'
import type { OptimizerSchedule } from '../../lib/api'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

interface GridOptimizerSchedulesPanelProps {
  schedules: OptimizerSchedule[]
  isLoadingSchedules: boolean
  runningScheduleId: string | null
  historyPortal?: HTMLElement | null
  onOpenNewSchedule: () => void
  onEditSchedule: (schedule: OptimizerSchedule) => void
  onToggleEnabled: (schedule: OptimizerSchedule) => void
  onRunNow: (schedule: OptimizerSchedule) => void
  onDeleteSchedule: (schedule: OptimizerSchedule) => void
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (range?: { from: number; to: number } | null) => string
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

export default function GridOptimizerSchedulesPanel({
  schedules,
  isLoadingSchedules,
  runningScheduleId,
  historyPortal,
  onOpenNewSchedule,
  onEditSchedule,
  onToggleEnabled,
  onRunNow,
  onDeleteSchedule,
  formatListLabel,
  formatDateRangeLabel,
}: GridOptimizerSchedulesPanelProps) {
  const [menuScheduleId, setMenuScheduleId] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuScheduleId) return undefined
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      setMenuScheduleId(null)
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuScheduleId(null)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuScheduleId])

  const panel = (
    <Panel className={cn('flex flex-col', historyPortal ? 'h-full min-h-0' : '')}>
      <PanelHeader className="px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock size={16} className="text-muted-foreground" />
            <PanelTitle>Schedules</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoadingSchedules && <span className="text-xs text-muted-foreground">Loading...</span>}
            <Button
              variant="primary"
              size="sm"
              className="min-h-9 whitespace-nowrap rounded-full px-4"
              onClick={onOpenNewSchedule}
            >
              <Plus size={15} />
              New Schedule
            </Button>
          </div>
        </div>
      </PanelHeader>

      {schedules.length === 0 ? (
        <PanelContent className="text-sm text-muted-foreground">No schedules yet.</PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {schedules.map((schedule) => {
            const isRunningNow = runningScheduleId === schedule.id
            return (
              <div
                key={schedule.id}
                className={cn(
                  'rounded-[18px] border px-3.5 py-3',
                  schedule.enabled
                    ? 'border-border/75 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.42),hsl(var(--surface)/0.78))]'
                    : 'border-border/65 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.58))] opacity-85'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                          schedule.enabled
                            ? 'border-primary/28 bg-primary/10 text-primary'
                            : 'border-border/75 bg-[hsl(var(--surface-soft)/0.25)] text-muted-foreground'
                        )}
                      >
                        {schedule.enabled ? 'Enabled' : 'Paused'}
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                        {formatCadence(schedule)}
                      </span>
                    </div>
                    <div className="mt-1.5 truncate text-[15px] font-semibold text-foreground">
                      {schedule.name}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      Next run {formatNextRun(schedule.next_run_at)}
                    </div>
                  </div>

                  <div className="relative" ref={menuScheduleId === schedule.id ? menuRef : null}>
                    <button
                      type="button"
                      aria-label="Schedule actions"
                      onClick={() => setMenuScheduleId((prev) => (prev === schedule.id ? null : schedule.id))}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground transition hover:border-primary/18 hover:text-foreground"
                    >
                      {isRunningNow ? <Loader2 size={15} className="animate-spin" /> : <MoreHorizontal size={15} />}
                    </button>

                    {menuScheduleId === schedule.id && (
                      <div className="absolute right-0 top-full z-20 mt-2 w-44 rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]">
                        <button
                          type="button"
                          onClick={() => {
                            setMenuScheduleId(null)
                            onEditSchedule(schedule)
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
                            onRunNow(schedule)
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
                            onToggleEnabled(schedule)
                          }}
                          className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
                        >
                          <Power size={14} className="text-muted-foreground" />
                          {schedule.enabled ? 'Pause schedule' : 'Resume schedule'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuScheduleId(null)
                            onDeleteSchedule(schedule)
                          }}
                          className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
                        >
                          <Trash2 size={14} />
                          Delete schedule
                        </button>
                      </div>
                    )}
                  </div>
                </div>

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
                      {formatDateRangeLabel(schedule.request_summary.range)}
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

  return historyPortal ? createPortal(panel, historyPortal) : panel
}
