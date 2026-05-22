import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CalendarClock } from 'lucide-react'
import type { OptimizerRunSummary, OptimizerSchedule } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import GridOptimizerScheduleActionsMenu from './GridOptimizerScheduleActionsMenu'
import GridOptimizerScheduleCard from './GridOptimizerScheduleCard'
import { useScheduleActionsMenu } from './useScheduleActionsMenu'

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
    lookback?: OptimizerSchedule['request_summary']['lookback'] | OptimizerSchedule['request']['lookback'],
  ) => string
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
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
  const { t } = useI18n()
  const { menuScheduleId, menuRef, triggerRefs, menuPosition, toggleMenu, closeMenu } =
    useScheduleActionsMenu(schedules)

  const activeMenuSchedule = menuScheduleId
    ? schedules.find((schedule) => schedule.id === menuScheduleId) ?? null
    : null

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
            <PanelTitle>{t('scan.schedules.title')}</PanelTitle>
          </div>
          <div className="flex items-center gap-3">
            {isLoadingSchedules && <span className="text-xs text-muted-foreground">{t('common.loading')}</span>}
            {headerAction}
          </div>
        </div>
      </PanelHeader>

      {schedules.length === 0 ? (
        <PanelContent className="text-sm text-muted-foreground">{t('scan.schedules.empty')}</PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {schedules.map((schedule) => (
            <GridOptimizerScheduleCard
              key={schedule.id}
              schedule={schedule}
              activeRun={activeScheduleRunById.get(schedule.id) ?? null}
              runningScheduleId={runningScheduleId}
              triggerRefs={triggerRefs}
              onToggleMenu={toggleMenu}
              formatListLabel={formatListLabel}
              formatDateRangeLabel={formatDateRangeLabel}
              formatPresetCount={formatPresetCount}
              formatDurationMs={formatDurationMs}
            />
          ))}
        </div>
      )}
    </Panel>
  )

  return (
    <>
      {historyPortal ? createPortal(panel, historyPortal) : panel}
      <GridOptimizerScheduleActionsMenu
        schedule={activeMenuSchedule}
        position={menuPosition}
        menuRef={menuRef}
        onCloseMenu={closeMenu}
        onEditSchedule={onEditSchedule}
        onToggleEnabled={onToggleEnabled}
        onRunNow={onRunNow}
        onDeleteSchedule={onDeleteSchedule}
      />
    </>
  )
}
