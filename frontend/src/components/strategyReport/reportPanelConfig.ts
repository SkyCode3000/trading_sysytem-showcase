import type { StrategyReportMetricsTab } from '../../lib/userSettings'

export const activeTabButtonClass =
  'border-border/80 bg-[hsl(var(--surface-soft)/0.76)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]'

export const inactiveTabButtonClass =
  'border-transparent text-muted-foreground hover:border-border/70 hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground'

export const METRICS_TABS: Array<{ key: StrategyReportMetricsTab; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'performance', label: 'Performance' },
  { key: 'tradesAnalysis', label: 'Trades analysis' },
  { key: 'capital', label: 'Capital efficiency' },
  { key: 'runups', label: 'Run-ups' },
]
