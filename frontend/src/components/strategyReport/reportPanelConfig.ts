import type { StrategyReportMetricsTab } from '../../lib/userSettings'
import type { TranslationKey } from '../../i18n'

export const activeTabButtonClass =
  'border-border/80 bg-[hsl(var(--surface-soft)/0.76)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]'

export const inactiveTabButtonClass =
  'border-transparent text-muted-foreground hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground'

export const METRICS_TABS: Array<{ key: StrategyReportMetricsTab; labelKey: TranslationKey }> = [
  { key: 'overview', labelKey: 'report.tab.overview' },
  { key: 'performance', labelKey: 'report.tab.performance' },
  { key: 'tradesAnalysis', labelKey: 'report.tab.tradesAnalysis' },
  { key: 'capital', labelKey: 'report.tab.capital' },
  { key: 'runups', labelKey: 'report.tab.runups' },
]
