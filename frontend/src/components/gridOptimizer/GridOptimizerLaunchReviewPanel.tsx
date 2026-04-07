import type { ReactNode } from 'react'

type OptimizerMode = 'manual' | 'schedule'

type GridOptimizerLaunchReviewPanelProps = {
  optimizerMode: OptimizerMode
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
      <div className="rounded-[16px] border border-border/80 bg-[hsl(var(--panel-bg)/0.98)] shadow-[0_-10px_20px_hsl(var(--shadow)/0.1)]">
        <div className="space-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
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
          <div className="text-xs text-muted-foreground">{estimatedScopeSummary}</div>
          {optimizerSpaceTopContributors ? (
            <div
              className="truncate text-[11px] text-muted-foreground/80"
              title={`Main contributors: ${optimizerSpaceTopContributors}`}
            >
              Main contributors: {optimizerSpaceTopContributors}
            </div>
          ) : null}
          {preflightNotice}
          {errorMessage ? (
            <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.15)] p-3 text-sm text-[hsl(var(--tv-red))]">
              {errorMessage}
            </div>
          ) : null}
          {compactSummaryStrip}
          {actionPanel}
        </div>
      </div>
    </div>
  )
}
