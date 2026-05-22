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
import type { ReportTranslate } from './reportShared'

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
  scriptName: string
  subTab: StrategyReportSubTab
  t: ReportTranslate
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
  scriptName,
  subTab,
  t,
}: StrategyReportHeaderProps) {
  return (
    <div className="border-b border-border/55 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),hsl(var(--background)/0.06))] px-3 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <div className="rounded-md border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--primary)/0.07)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.9)]">
            {t('report.header.report')}
          </div>
          <div className="max-w-[280px] truncate text-[14px] font-semibold text-foreground">{scriptName}</div>
          <div className="mx-0.5 h-4 w-px shrink-0 bg-border/60" />
          <button
            type="button"
            onClick={() => setSubTab('metrics')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition',
              subTab === 'metrics' ? activeTabButtonClass : inactiveTabButtonClass,
            )}
          >
            <BarChart3 size={13} />
            {t('report.header.metrics')}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trades')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium transition',
              subTab === 'trades' ? activeTabButtonClass : inactiveTabButtonClass,
            )}
          >
            <ListOrdered size={13} />
            {t('report.header.trades')}
          </button>

          {subTab === 'metrics' ? (
            <>
              <div className="mx-0.5 h-4 w-px shrink-0 bg-border/60" />
              {METRICS_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setMetricsTab(tab.key)}
                  className={cn(
                    'inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium transition',
                    metricsTab === tab.key
                      ? 'border-[hsl(var(--primary)/0.28)] bg-[linear-gradient(180deg,hsl(var(--primary)/0.13),hsl(var(--surface-soft)/0.54))] text-[hsl(var(--primary)/0.96)]'
                      : 'border-transparent text-muted-foreground hover:border-border/65 hover:bg-[hsl(var(--surface-soft)/0.32)] hover:text-foreground',
                  )}
                >
                  {t(tab.labelKey)}
                </button>
              ))}
            </>
          ) : null}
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
          t={t}
        />
      </div>
    </div>
  )
}
