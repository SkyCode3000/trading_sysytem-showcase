import type { ReactNode } from 'react'

type OptimizerMode = 'manual' | 'schedule'

type GridOptimizerLaunchReviewPanelProps = {
  optimizerMode: OptimizerMode
  presentation?: 'modal' | 'panel'
  totalConfigs: bigint
  inputCombinations: bigint
  marketSlots: bigint
  estimatedScopeSummary: string
  optimizerSpaceTopContributors: string
  preflightNotice: ReactNode
  errorMessage: string | null
  compactSummaryStrip: ReactNode
  actionPanel: ReactNode
  formatPresetCount: (value: number | bigint) => string
}

export default function GridOptimizerLaunchReviewPanel({
  optimizerMode,
  presentation = 'modal',
  totalConfigs,
  inputCombinations,
  marketSlots,
  estimatedScopeSummary,
  optimizerSpaceTopContributors,
  preflightNotice,
  errorMessage,
  compactSummaryStrip,
  actionPanel,
  formatPresetCount,
}: GridOptimizerLaunchReviewPanelProps) {
  return (
    <div className="shrink-0 border-t border-border/70 bg-[hsl(var(--panel-bg))] px-4 pb-4 pt-3">
      <div
        className={
          presentation === 'panel'
            ? 'space-y-2 rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-3.5 py-3'
            : 'space-y-3 rounded-[16px] border border-border/80 bg-[hsl(var(--panel-bg)/0.98)] px-4 py-3 shadow-[0_-10px_20px_hsl(var(--shadow)/0.1)]'
        }
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">
            {optimizerMode === 'schedule' ? 'Scheduled workload' : 'Estimated workload'}
          </span>
          <span className="text-lg font-semibold text-foreground">{formatPresetCount(totalConfigs)}</span>
          <span className="text-muted-foreground">configs</span>
          <span className="text-muted-foreground/75">
            from {formatPresetCount(inputCombinations)} combinations x {formatPresetCount(marketSlots)} slot
            {marketSlots === 1n ? '' : 's'}
          </span>
        </div>
        <div className="text-[11px] text-muted-foreground">{estimatedScopeSummary}</div>
        {preflightNotice}
        {errorMessage ? (
          <div className="rounded-[12px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.15)] px-3 py-2.5 text-sm text-[hsl(var(--tv-red))]">
            {errorMessage}
          </div>
        ) : null}
        {optimizerSpaceTopContributors ? (
          <div className="truncate text-[11px] text-muted-foreground/72" title={`Main contributors: ${optimizerSpaceTopContributors}`}>
            Main contributors: {optimizerSpaceTopContributors}
          </div>
        ) : null}
        {compactSummaryStrip}
        {actionPanel}
      </div>
    </div>
  )
}
