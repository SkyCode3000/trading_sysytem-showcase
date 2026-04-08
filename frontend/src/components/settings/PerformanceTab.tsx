import { Activity, Cpu } from 'lucide-react'
import { useAppStore } from '../../store/appStore'

const formatMs = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  if (value < 0.01) return '<0.01 ms'
  return `${value.toFixed(2)} ms`
}

const formatRate = (value?: number | null, unit = 'bars/s') => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '--'
  if (value < 0.01) return `<0.01 ${unit}`
  return `${value.toFixed(2)} ${unit}`
}

const shellSectionClass =
  'overflow-hidden rounded-[18px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.54),hsl(var(--surface)/0.74))] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
const titleClass = 'text-[13px] font-semibold text-foreground'
const labelClass = 'text-[11px] uppercase tracking-[0.14em] text-muted-foreground'
const valueClass = 'text-[13px] font-medium text-foreground'

function MetricCard({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-3">
      <div className={labelClass}>{label}</div>
      <div className="mt-2 text-[14px] font-semibold text-foreground">{value}</div>
    </div>
  )
}

function StageRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/55 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2">
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <span className={valueClass}>{value}</span>
    </div>
  )
}

export default function PerformanceTab() {
  const performance = useAppStore((state) => state.result?.performance)
  const engineUsed = useAppStore((state) => state.result?.engineUsed)

  if (!performance?.compile && !performance?.runtime) {
    return (
      <div className="px-4 py-4 text-[13px] text-muted-foreground">
        Run a backtest to see performance metrics.
      </div>
    )
  }

  return (
    <div className="space-y-4 px-4 pt-3 pb-4">
      {performance?.runtime ? (
        <section className={shellSectionClass}>
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
            <div className="flex items-center gap-2">
              <Activity size={15} className="text-primary/85" />
              <div className={titleClass}>Runtime</div>
            </div>
            <div className="text-[12px] text-muted-foreground">
              {performance.runtime.is_realtime ? 'Realtime' : 'Backtest'}
              {engineUsed ? ` · ${engineUsed.toUpperCase()}` : ''}
            </div>
          </div>

          <div className="space-y-4 px-4 py-4">
            <div className="grid grid-cols-2 gap-3">
              <MetricCard label="Total" value={formatMs(performance.runtime.total_ms)} />
              <MetricCard label="Avg per bar" value={formatMs(performance.runtime.avg_bar_ms)} />
              <MetricCard label="Bars/s" value={formatRate(performance.runtime.bars_per_sec)} />
              <MetricCard
                label="Bars"
                value={`${performance.runtime.bars_out} (in ${performance.runtime.bars_in})`}
              />
              <MetricCard
                label="Processed total"
                value={String(performance.runtime.bars_processed_total)}
              />
            </div>

            <div>
              <div className={labelClass}>Stages</div>
              <div className="mt-2 space-y-2">
                <StageRow label="Setup" value={formatMs(performance.runtime.setup_ms)} />
                <StageRow label="Reconstruct" value={formatMs(performance.runtime.reconstruct_ms)} />
                <StageRow label="Transform" value={formatMs(performance.runtime.transform_ms)} />
                <StageRow label="Execute" value={formatMs(performance.runtime.execute_ms)} />
                <StageRow label="Plots" value={formatMs(performance.runtime.plot_ms)} />
                <StageRow label="Equity" value={formatMs(performance.runtime.equity_ms)} />
                <StageRow label="Finalize" value={formatMs(performance.runtime.finalize_ms)} />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {performance?.compile ? (
        <section className={shellSectionClass}>
          <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
            <div className="flex items-center gap-2">
              <Cpu size={15} className="text-primary/85" />
              <div className={titleClass}>Compiler</div>
            </div>
            <div className="text-[12px] text-muted-foreground">
              {performance.compile.from_cache ? 'Cache hit' : 'Compiled'}
            </div>
          </div>

          <div className="space-y-4 px-4 py-4">
            <div className="grid grid-cols-2 gap-3">
              <MetricCard label="Total" value={formatMs(performance.compile.total_ms)} />
              <MetricCard label="Tokens" value={String(performance.compile.counts.tokens)} />
              <MetricCard
                label="Instructions"
                value={String(performance.compile.counts.instructions)}
              />
              <MetricCard label="Functions" value={String(performance.compile.counts.functions)} />
              <MetricCard label="Inputs" value={String(performance.compile.counts.inputs)} />
            </div>

            <div>
              <div className={labelClass}>Stages</div>
              <div className="mt-2 space-y-2">
                {performance.compile.stages.map((stage) => (
                  <StageRow
                    key={stage.name}
                    label={stage.name}
                    value={formatMs(stage.duration_ms)}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  )
}
