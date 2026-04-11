import { Search } from 'lucide-react'
import TimeframeSelector from './TimeframeSelector'
import type { ChartHistoryStatus } from './useChartHistoryPaging'

type StatusLineItem = {
  id: string
  label: string
  value: string
}

type ChartPanelToolbarProps = {
  symbol: string
  timeframe: string
  onOpenSymbolModal: () => void
  onTimeframeChange: (timeframe: string) => void
}

export function ChartPanelToolbar({
  symbol,
  timeframe,
  onOpenSymbolModal,
  onTimeframeChange,
}: ChartPanelToolbarProps) {
  return (
    <div className="shell-panel absolute left-4 top-4 z-30 flex items-center gap-2 rounded-[14px] px-3 py-2">
      <button
        type="button"
        onClick={onOpenSymbolModal}
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary/80"
        aria-label="Select symbol"
      >
        <span>{symbol}</span>
        <Search size={12} className="text-muted-foreground" />
      </button>
      <div className="h-4 w-px bg-border" />
      <TimeframeSelector value={timeframe} onChange={onTimeframeChange} />
    </div>
  )
}

type ChartHistoryStatusToastProps = {
  status: ChartHistoryStatus
  text: string
}

export function ChartHistoryStatusToast({ status, text }: ChartHistoryStatusToastProps) {
  if (status === 'idle') return null

  return (
    <div className="pointer-events-none absolute right-4 top-4 z-30">
      <div
        className={`shell-panel-soft rounded-2xl px-3 py-2 text-xs shadow-[0_10px_28px_hsl(var(--shadow)/0.2)] ${
          status === 'error'
            ? 'border border-[hsl(var(--tv-red)/0.35)] text-[hsl(var(--tv-red))]'
            : status === 'done'
              ? 'border border-[hsl(var(--tv-blue)/0.35)] text-foreground'
              : 'border border-[hsl(var(--primary)/0.35)] text-foreground'
        }`}
      >
        <div className="flex items-center gap-2">
          {status === 'loading' ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary/35 border-t-primary" />
          ) : null}
          {status === 'done' ? <span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--tv-blue))]" /> : null}
          {status === 'error' ? <span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--tv-red))]" /> : null}
          <span>{text}</span>
        </div>
      </div>
    </div>
  )
}

type ChartStatusLineOverlayProps = {
  showToolbar: boolean
  showInputs: boolean
  showValues: boolean
  inputs: StatusLineItem[]
  values: StatusLineItem[]
}

export function ChartStatusLineOverlay({
  showToolbar,
  showInputs,
  showValues,
  inputs,
  values,
}: ChartStatusLineOverlayProps) {
  if (!showInputs && !showValues) return null

  return (
    <div
      className={`shell-panel-soft absolute left-4 ${showToolbar ? 'top-[76px]' : 'top-4'} z-20 max-w-[72%] rounded-2xl px-3 py-2 text-[12px] text-foreground`}
    >
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {showInputs
          ? inputs.map((item) => (
              <span key={`input-${item.id}`} className="flex items-center gap-1">
                <span className="text-muted-foreground">{item.label}:</span>
                <span>{item.value}</span>
              </span>
            ))
          : null}
        {showValues
          ? values.map((item) => (
              <span key={`plot-${item.id}`} className="flex items-center gap-1">
                <span className="text-muted-foreground">{item.label}:</span>
                <span>{item.value}</span>
              </span>
            ))
          : null}
      </div>
    </div>
  )
}
