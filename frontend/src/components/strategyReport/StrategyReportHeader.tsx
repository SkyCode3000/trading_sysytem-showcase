import type { Dispatch, RefObject, SetStateAction } from 'react'
import { BarChart3, ListOrdered } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { ReportRangeKey } from '../../lib/strategyReport'
import type {
  StrategyReportMetricsTab,
  StrategyReportSubTab,
} from '../../lib/userSettings'
import ReportRangeControls from './ReportRangeControls'
import {
  METRICS_TABS,
  activeTabButtonClass,
  inactiveTabButtonClass,
} from './reportPanelConfig'
import type {
  BacktestRunStatusText,
  ReportRunStatusText,
} from './reportPanelState'

type StrategyReportHeaderProps = {
  applyCustomRange: () => void
  applyRangeSelection: (
    nextRangeKey: ReportRangeKey,
    nextCustomRange?: { from: number; to: number } | null,
  ) => void
  customRangeDraft: { from: string; to: string }
  isCustomRangeOpen: boolean
  isRangeMenuOpen: boolean
  metricsTab: StrategyReportMetricsTab
  openCustomRangeEditor: () => void
  rangeKey: ReportRangeKey
  rangeLabel: string
  rangeMenuRef: RefObject<HTMLDivElement>
  reportRunStatusText: ReportRunStatusText | null
  runStatusText: BacktestRunStatusText | null
  setCustomRangeDraft: Dispatch<SetStateAction<{ from: string; to: string }>>
  setIsCustomRangeOpen: Dispatch<SetStateAction<boolean>>
  setIsRangeMenuOpen: Dispatch<SetStateAction<boolean>>
  setMetricsTab: Dispatch<SetStateAction<StrategyReportMetricsTab>>
  setSubTab: Dispatch<SetStateAction<StrategyReportSubTab>>
  strategyName: string
  subTab: StrategyReportSubTab
}

export default function StrategyReportHeader({
  applyCustomRange,
  applyRangeSelection,
  customRangeDraft,
  isCustomRangeOpen,
  isRangeMenuOpen,
  metricsTab,
  openCustomRangeEditor,
  rangeKey,
  rangeLabel,
  rangeMenuRef,
  reportRunStatusText,
  runStatusText,
  setCustomRangeDraft,
  setIsCustomRangeOpen,
  setIsRangeMenuOpen,
  setMetricsTab,
  setSubTab,
  strategyName,
  subTab,
}: StrategyReportHeaderProps) {
  return (
    <div className="border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.54),transparent)] px-4 py-3">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div className="rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Report
            </div>
            <div className="truncate text-[17px] font-semibold text-foreground">{strategyName}</div>
          </div>
        </div>

        <ReportRangeControls
          applyCustomRange={applyCustomRange}
          applyRangeSelection={applyRangeSelection}
          customRangeDraft={customRangeDraft}
          isCustomRangeOpen={isCustomRangeOpen}
          isRangeMenuOpen={isRangeMenuOpen}
          openCustomRangeEditor={openCustomRangeEditor}
          rangeKey={rangeKey}
          rangeLabel={rangeLabel}
          rangeMenuRef={rangeMenuRef}
          reportRunStatusText={reportRunStatusText}
          runStatusText={runStatusText}
          setCustomRangeDraft={setCustomRangeDraft}
          setIsCustomRangeOpen={setIsCustomRangeOpen}
          setIsRangeMenuOpen={setIsRangeMenuOpen}
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('metrics')}
          className={cn(
            'inline-flex items-center gap-2 rounded-[11px] border px-3 py-1.5 text-[13px] font-medium transition',
            subTab === 'metrics' ? activeTabButtonClass : inactiveTabButtonClass,
          )}
        >
          <BarChart3 size={14} />
          Metrics
        </button>
        <button
          type="button"
          onClick={() => setSubTab('trades')}
          className={cn(
            'inline-flex items-center gap-2 rounded-[11px] border px-3 py-1.5 text-[13px] font-medium transition',
            subTab === 'trades' ? activeTabButtonClass : inactiveTabButtonClass,
          )}
        >
          <ListOrdered size={14} />
          List of trades
        </button>

        {subTab === 'metrics' ? (
          <>
            <div className="mx-1 h-4 w-px shrink-0 bg-border/80" />
            {METRICS_TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setMetricsTab(tab.key)}
                className={cn(
                  'inline-flex items-center rounded-[10px] border px-2.5 py-1 text-[11px] font-medium transition',
                  metricsTab === tab.key
                    ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                    : 'border-transparent text-muted-foreground hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground',
                )}
              >
                {tab.label}
              </button>
            ))}
          </>
        ) : null}
      </div>
    </div>
  )
}
