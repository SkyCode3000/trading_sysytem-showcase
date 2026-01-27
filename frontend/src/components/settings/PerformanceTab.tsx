import { useAppStore } from '../../store/appStore'

const formatMs = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value < 0.01) return '<0.01 ms'
  return `${value.toFixed(2)} ms`
}

const formatRate = (value?: number | null, unit = 'bars/s') => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  if (value < 0.01) return `<0.01 ${unit}`
  return `${value.toFixed(2)} ${unit}`
}

const sectionClass =
  'rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] p-3'
const titleClass = 'text-[13px] font-semibold text-[hsl(var(--foreground))]'
const labelClass = 'text-[12px] text-[hsl(var(--muted-foreground))]'
const valueClass = 'text-[12px] text-[hsl(var(--foreground))]'

export default function PerformanceTab() {
  const performance = useAppStore((state) => state.result?.performance)
  const engineUsed = useAppStore((state) => state.result?.engineUsed)

  if (!performance?.compile && !performance?.runtime) {
    return (
      <div className="p-4 text-[13px] text-[hsl(var(--muted-foreground))]">
        Run a backtest to see performance metrics.
      </div>
    )
  }

  return (
    <div className="px-4 pt-3 pb-4 space-y-4">
      {performance?.runtime && (
        <div className={sectionClass}>
          <div className="flex items-center justify-between">
            <div className={titleClass}>Runtime</div>
            <div className={labelClass}>
              {performance.runtime.is_realtime ? 'Realtime' : 'Backtest'}
              {engineUsed ? ` · ${engineUsed.toUpperCase()}` : ''}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className={labelClass}>Total</div>
              <div className={valueClass}>{formatMs(performance.runtime.total_ms)}</div>
            </div>
            <div>
              <div className={labelClass}>Avg per bar</div>
              <div className={valueClass}>{formatMs(performance.runtime.avg_bar_ms)}</div>
            </div>
            <div>
              <div className={labelClass}>Bars/s</div>
              <div className={valueClass}>
                {formatRate(performance.runtime.bars_per_sec)}
              </div>
            </div>
            <div>
              <div className={labelClass}>Bars</div>
              <div className={valueClass}>
                {performance.runtime.bars_out} (in {performance.runtime.bars_in})
              </div>
            </div>
            <div>
              <div className={labelClass}>Processed total</div>
              <div className={valueClass}>{performance.runtime.bars_processed_total}</div>
            </div>
          </div>
          <div className="mt-3">
            <div className={labelClass}>Stages</div>
            <div className="mt-2 space-y-1">
              {[
                ['Setup', performance.runtime.setup_ms],
                ['Reconstruct', performance.runtime.reconstruct_ms],
                ['Transform', performance.runtime.transform_ms],
                ['Execute', performance.runtime.execute_ms],
                ['Plots', performance.runtime.plot_ms],
                ['Equity', performance.runtime.equity_ms],
                ['Finalize', performance.runtime.finalize_ms],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between text-[12px]">
                  <span className={labelClass}>{label}</span>
                  <span className={valueClass}>{formatMs(value as number)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {performance?.compile && (
        <div className={sectionClass}>
          <div className="flex items-center justify-between">
            <div className={titleClass}>Compiler</div>
            <div className={labelClass}>
              {performance.compile.from_cache ? 'Cache hit' : 'Compiled'}
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <div className={labelClass}>Total</div>
              <div className={valueClass}>{formatMs(performance.compile.total_ms)}</div>
            </div>
            <div>
              <div className={labelClass}>Tokens</div>
              <div className={valueClass}>{performance.compile.counts.tokens}</div>
            </div>
            <div>
              <div className={labelClass}>Instructions</div>
              <div className={valueClass}>{performance.compile.counts.instructions}</div>
            </div>
            <div>
              <div className={labelClass}>Functions</div>
              <div className={valueClass}>{performance.compile.counts.functions}</div>
            </div>
            <div>
              <div className={labelClass}>Inputs</div>
              <div className={valueClass}>{performance.compile.counts.inputs}</div>
            </div>
          </div>
          <div className="mt-3">
            <div className={labelClass}>Stages</div>
            <div className="mt-2 space-y-1">
              {performance.compile.stages.map((stage) => (
                <div key={stage.name} className="flex items-center justify-between text-[12px]">
                  <span className={labelClass}>{stage.name}</span>
                  <span className={valueClass}>{formatMs(stage.duration_ms)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
