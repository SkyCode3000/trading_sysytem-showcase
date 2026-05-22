import { CalendarClock, Plus } from 'lucide-react'
import type {
  OptimizerRunSummary,
  OptimizerSchedule,
} from '../../lib/api'
import { useI18n } from '../../i18n'
import Button from '../../components/ui/Button'
import GridOptimizerHistoryPanel from './GridOptimizerHistoryPanel'
import GridOptimizerSchedulesPanel from './GridOptimizerSchedulesPanel'
import GridOptimizerSidebar from './GridOptimizerSidebar'
import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerSchedules from './useGridOptimizerSchedules'
import type {
  GridOptimizerContentView,
  GridOptimizerSidebarTab,
} from './gridOptimizerShellTypes'
import {
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
} from './utils'
import { formatDateRangeLabelLocalized } from './gridOptimizerI18n'

type GridOptimizerSidebarHostProps = {
  historyPortal?: HTMLElement | null
  controlSlot?: React.ReactNode
  activeTab: GridOptimizerSidebarTab
  contentView: GridOptimizerContentView
  activeScheduleRunById: Map<string, OptimizerRunSummary>
  controller: ReturnType<typeof useGridOptimizerController>
  schedules: ReturnType<typeof useGridOptimizerSchedules>
  repeatingRunId: string | null
  onChangeTab: (tab: GridOptimizerSidebarTab) => void
  onOpenNewRun: () => void
  onOpenNewSchedule: () => void
  onSelectRun: (runId: string) => Promise<void>
  onRepeatRun: (run: OptimizerRunSummary) => void
  onEditSchedule: (schedule: OptimizerSchedule) => void
  onDeleteSchedule: (schedule: OptimizerSchedule) => void
}

export default function GridOptimizerSidebarHost({
  historyPortal,
  controlSlot,
  activeTab,
  contentView,
  activeScheduleRunById,
  controller,
  schedules,
  repeatingRunId,
  onChangeTab,
  onOpenNewRun,
  onOpenNewSchedule,
  onSelectRun,
  onRepeatRun,
  onEditSchedule,
  onDeleteSchedule,
}: GridOptimizerSidebarHostProps) {
  const { t } = useI18n()
  const formatLocalizedDateRangeLabel = (
    range?: { from: number; to: number } | null,
    lookback?: OptimizerSchedule['request_summary']['lookback'] | OptimizerSchedule['request']['lookback'],
  ) => formatDateRangeLabelLocalized(t, range, lookback ?? null)

  return (
    <GridOptimizerSidebar
      historyPortal={historyPortal}
      activeTab={activeTab}
      onChangeTab={onChangeTab}
      controlSlot={controlSlot}
    >
      {activeTab === 'runs' ? (
        <GridOptimizerHistoryPanel
          headerAction={
            <Button
              type="button"
              variant={contentView === 'builder' && activeTab === 'runs' ? 'secondary' : 'ghost'}
              size="sm"
              className="min-h-9 rounded-[12px] px-3"
              onClick={onOpenNewRun}
            >
              <Plus size={14} />
              {t('scan.history.new')}
            </Button>
          }
          runHistory={controller.runHistory}
          isLoadingRuns={controller.isLoadingRuns}
          activeRunId={controller.activeRunId}
          statusClock={controller.statusClock}
          queueTimingByRunId={controller.queueTimingByRunId}
          onSelectRun={(runId) => void onSelectRun(runId)}
          onOpenNewRun={onOpenNewRun}
          onCancelRun={(runId) => {
            controller.setActiveRunId(runId)
            void controller.handleCancel(runId)
          }}
          onDeleteRun={controller.setDeleteCandidate}
          onRepeatRun={onRepeatRun}
          repeatingRunId={repeatingRunId}
          computeRunProgressValue={computeRunProgressValue}
          estimateRunSpeed={estimateRunSpeed}
          estimateRunningEtaMs={estimateRunningEtaMs}
          formatListLabel={formatListLabel}
          formatDateRangeLabel={formatLocalizedDateRangeLabel}
          formatPresetCount={formatPresetCount}
          formatDurationMs={formatDurationMs}
          formatSignedMetric={formatSignedMetric}
          error={controller.error}
          runError={controller.runError}
        />
      ) : (
        <GridOptimizerSchedulesPanel
          headerAction={
            <Button
              type="button"
              variant={contentView === 'builder' && activeTab === 'schedules' ? 'secondary' : 'ghost'}
              size="sm"
              className="min-h-9 rounded-[12px] px-3"
              onClick={onOpenNewSchedule}
            >
              <CalendarClock size={14} />
              {t('scan.history.new')}
            </Button>
          }
          schedules={schedules.schedules}
          isLoadingSchedules={schedules.isLoadingSchedules}
          runningScheduleId={schedules.runningScheduleId}
          activeScheduleRunById={activeScheduleRunById}
          onEditSchedule={onEditSchedule}
          onToggleEnabled={(schedule) => void schedules.handleToggleEnabled(schedule)}
          onRunNow={(schedule) => void schedules.handleRunScheduleNow(schedule)}
          onDeleteSchedule={onDeleteSchedule}
          formatListLabel={formatListLabel}
          formatDateRangeLabel={formatLocalizedDateRangeLabel}
          formatPresetCount={formatPresetCount}
          formatDurationMs={formatDurationMs}
        />
      )}
    </GridOptimizerSidebar>
  )
}
