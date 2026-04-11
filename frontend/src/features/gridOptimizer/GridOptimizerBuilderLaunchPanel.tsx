import { Zap } from 'lucide-react'
import Button from '../../components/ui/Button'
import GridOptimizerLaunchReviewPanel from './GridOptimizerLaunchReviewPanel'
import type { OptimizerModalMode, OptimizerPreparedOverrides, OptimizerSpaceEstimate } from './types'

type StrategyOption = { id: string; name: string }
type ScopeSummaryRow = { label: string; value: string; description?: string }

type GridOptimizerBuilderLaunchPanelProps = {
  optimizerMode: OptimizerModalMode
  presentation: 'modal' | 'panel'
  editingScheduleId: string | null
  selectedStrategy: StrategyOption | null
  scopeSummaryRows: ScopeSummaryRow[]
  optimizerSpaceEstimate: Pick<
    OptimizerSpaceEstimate,
    'inputCombinations' | 'marketSlots' | 'totalConfigs' | 'exceedsBackendLimit'
  >
  preparedOptimizerOverrides: Pick<OptimizerPreparedOverrides, 'enabled' | 'invalidReasons'>
  formatPresetCount: (value: number | bigint) => string
  scheduleError: string | null
  error: string | null
  runError: string | null
  runStatus: string | null
  isSavingSchedule: boolean
  isRunning: boolean
  isRunBlockedByPreflight: boolean
  handleSaveSchedule: () => Promise<void>
  handleRun: () => void
  handleCancel: () => void
}

export default function GridOptimizerBuilderLaunchPanel({
  optimizerMode,
  presentation,
  editingScheduleId,
  selectedStrategy,
  scopeSummaryRows,
  optimizerSpaceEstimate,
  preparedOptimizerOverrides,
  formatPresetCount,
  scheduleError,
  error,
  runError,
  runStatus,
  isSavingSchedule,
  isRunning,
  isRunBlockedByPreflight,
  handleSaveSchedule,
  handleRun,
  handleCancel,
}: GridOptimizerBuilderLaunchPanelProps) {
  const compactScopeRows = scopeSummaryRows.filter((row) => row.label !== 'Strategy' && row.label !== 'Total jobs')

  const compactSummaryStrip =
    compactScopeRows.length > 0 ? (
      <div className="flex flex-wrap gap-2">
        {compactScopeRows.map((row) => (
          <div
            key={row.label}
            className="inline-flex max-w-full items-center gap-2 rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-3 py-1.5 text-xs"
          >
            <span className="uppercase tracking-[0.14em] text-muted-foreground">{row.label}</span>
            <span className="truncate font-medium text-foreground">{row.value}</span>
          </div>
        ))}
      </div>
    ) : null

  const preflightNotice = preparedOptimizerOverrides.invalidReasons.length > 0 ? (
    <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      <div className="font-semibold">Fix invalid parameter ranges before launch</div>
      <ul className="mt-2 space-y-1">
        {preparedOptimizerOverrides.invalidReasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  ) : preparedOptimizerOverrides.enabled.length === 0 ? (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
      Enable at least one parameter to generate optimization presets.
    </div>
  ) : optimizerSpaceEstimate.exceedsBackendLimit ? (
    <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      Estimated {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} combinations x{' '}
      {formatPresetCount(optimizerSpaceEstimate.marketSlots)} slots ={' '}
      {formatPresetCount(optimizerSpaceEstimate.totalConfigs)} configs.
    </div>
  ) : null

  const actionPanel = (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {optimizerMode === 'manual' && runStatus ? (
        <div className="mr-auto rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
          Status: <span className="font-medium text-foreground">{runStatus}</span>
        </div>
      ) : null}
      <Button
        onClick={() => {
          if (optimizerMode === 'schedule') {
            void handleSaveSchedule()
            return
          }
          handleRun()
        }}
        disabled={
          optimizerMode === 'schedule'
            ? isSavingSchedule || !selectedStrategy || isRunBlockedByPreflight
            : isRunning || !selectedStrategy || isRunBlockedByPreflight
        }
        variant="primary"
        size="md"
        className="min-h-[42px] min-w-[220px] px-6 shadow-[0_10px_22px_hsl(var(--shadow)/0.16)] hover:translate-y-0 hover:brightness-100"
      >
        <Zap size={16} />
        {optimizerMode === 'schedule'
          ? isSavingSchedule
            ? 'Saving...'
            : editingScheduleId
              ? 'Update Schedule'
              : 'Save Schedule'
          : isRunning
            ? 'Queued...'
            : 'Run Optimization'}
      </Button>
      {optimizerMode === 'manual' && isRunning ? (
        <Button onClick={handleCancel} variant="outline" size="md">
          Cancel
        </Button>
      ) : null}
    </div>
  )

  return (
    <GridOptimizerLaunchReviewPanel
      optimizerMode={optimizerMode}
      presentation={presentation}
      totalConfigs={optimizerSpaceEstimate.totalConfigs}
      inputCombinations={optimizerSpaceEstimate.inputCombinations}
      marketSlots={optimizerSpaceEstimate.marketSlots}
      preflightNotice={preflightNotice}
      errorMessage={optimizerMode === 'schedule' ? scheduleError : error ?? runError}
      compactSummaryStrip={compactSummaryStrip}
      actionPanel={actionPanel}
      formatPresetCount={formatPresetCount}
    />
  )
}
