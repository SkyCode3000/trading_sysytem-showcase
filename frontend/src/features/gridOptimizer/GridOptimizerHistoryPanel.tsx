import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import { History, Plus } from 'lucide-react'
import type { OptimizerRunSummary } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import type { QueueTiming } from './gridOptimizerHistoryModel'
import GridOptimizerHistoryRunCard from './GridOptimizerHistoryRunCard'
import { useRunActionsMenu } from './useRunActionsMenu'

interface GridOptimizerHistoryPanelProps {
  historyPortal?: HTMLElement | null
  headerAction?: ReactNode
  runHistory: OptimizerRunSummary[]
  isLoadingRuns: boolean
  activeRunId: string | null
  statusClock: number
  queueTimingByRunId: Map<string, QueueTiming>
  onSelectRun: (runId: string) => void
  onOpenNewRun?: () => void
  onCancelRun: (runId: string) => void
  onDeleteRun: (run: OptimizerRunSummary) => void
  onRepeatRun: (run: OptimizerRunSummary) => void
  repeatingRunId: string | null
  computeRunProgressValue: (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => number | null
  estimateRunSpeed: (
    run: Pick<OptimizerRunSummary, 'started_at' | 'processed_configs' | 'total_configs' | 'eta_ms'>,
    now: number
  ) => number | null
  estimateRunningEtaMs: (run: OptimizerRunSummary, now: number) => number | null
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (range?: { from: number; to: number } | null) => string
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  error: string | null
  runError: string | null
}

export default function GridOptimizerHistoryPanel({
  historyPortal,
  headerAction,
  runHistory,
  isLoadingRuns,
  activeRunId,
  statusClock,
  queueTimingByRunId,
  onSelectRun,
  onOpenNewRun,
  onCancelRun,
  onDeleteRun,
  onRepeatRun,
  repeatingRunId,
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatListLabel,
  formatDateRangeLabel,
  formatPresetCount,
  formatDurationMs,
  formatSignedMetric,
  error,
  runError,
}: GridOptimizerHistoryPanelProps) {
  const { t } = useI18n()
  const { menuRunId, menuRef, toggleMenuRunId, closeMenu } = useRunActionsMenu()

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
            <History size={16} className="text-muted-foreground" />
            <PanelTitle>{t('scan.history.runHistory')}</PanelTitle>
          </div>
          <div className="flex items-center gap-3">
            {isLoadingRuns && <span className="text-xs text-muted-foreground">{t('scan.history.loading')}</span>}
            {headerAction}
          </div>
        </div>
      </PanelHeader>

      {(error || runError) && (
        <div className="border-b border-[hsl(var(--tv-red)/0.25)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">
          {error ?? runError}
        </div>
      )}

      {runHistory.length === 0 ? (
        <PanelContent className="flex min-h-[220px] items-center justify-center text-center">
          <div className="max-w-xs">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground">
              <History size={16} />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">{t('scan.history.noRuns')}</div>
            <div className="mt-1.5 text-xs leading-5 text-muted-foreground">
              {t('scan.history.noRunsCopy')}
            </div>
            {onOpenNewRun ? (
              <Button variant="secondary" size="sm" className="mt-4 rounded-lg" onClick={onOpenNewRun}>
                <Plus size={14} />
                {t('scan.history.newRun')}
              </Button>
            ) : null}
          </div>
        </PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {runHistory.map((run) => (
            <GridOptimizerHistoryRunCard
              key={run.id}
              activeRunId={activeRunId}
              computeRunProgressValue={computeRunProgressValue}
              estimateRunSpeed={estimateRunSpeed}
              estimateRunningEtaMs={estimateRunningEtaMs}
              formatDateRangeLabel={formatDateRangeLabel}
              formatDurationMs={formatDurationMs}
              formatListLabel={formatListLabel}
              formatPresetCount={formatPresetCount}
              formatSignedMetric={formatSignedMetric}
              isMenuOpen={menuRunId === run.id}
              menuRef={menuRef}
              onCancelRun={onCancelRun}
              onCloseMenu={closeMenu}
              onDeleteRun={onDeleteRun}
              onRepeatRun={onRepeatRun}
              onSelectRun={onSelectRun}
              onToggleMenu={toggleMenuRunId}
              queueTiming={queueTimingByRunId.get(run.id)}
              repeatingRunId={repeatingRunId}
              run={run}
              statusClock={statusClock}
            />
          ))}
        </div>
      )}
    </Panel>
  )

  return historyPortal ? createPortal(panel, historyPortal) : panel
}
