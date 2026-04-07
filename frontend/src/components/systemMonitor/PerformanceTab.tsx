import type { ReactNode } from 'react'
import type { SystemMonitorInfo, SystemMonitorSample } from '../../lib/systemMonitor'
import MonitorSparkline from './MonitorSparkline'
import { formatBytes, formatPercent, formatWatts } from './monitorFormatting'

type PerformanceTabProps = {
  info: SystemMonitorInfo | null
  latest: SystemMonitorSample | null
  history: SystemMonitorSample[]
}

const EM_DASH = '\u2014'
const DEGREE = '\u00B0'

function Section({
  title,
  metricLabel,
  metricValue,
  metricToneClass,
  children,
}: {
  title: string
  metricLabel?: string
  metricValue?: string
  metricToneClass?: string
  children: ReactNode
}) {
  return (
    <section className="rounded-[15px] border border-border/55 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.18),hsl(var(--surface-soft)/0.1))] p-4">
      <div className="flex items-start justify-between gap-4">
        <h3 className="text-[13px] font-semibold text-foreground">{title}</h3>
        {metricLabel && metricValue ? (
          <div className="rounded-[11px] border border-border/55 bg-background/26 px-3 py-1.5 text-right">
            <div
              className={metricToneClass ?? 'text-muted-foreground'}
              style={{ fontSize: '10px', letterSpacing: '0.14em' }}
            >
              {metricLabel.toUpperCase()}
            </div>
            <div className="mt-1 text-[1.05rem] font-semibold text-foreground">{metricValue}</div>
          </div>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function StatCard({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="rounded-[11px] border border-border/55 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/78">
        {label}
      </div>
      <div className="mt-1.5 break-words text-[1rem] font-semibold leading-5 text-foreground">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
    </div>
  )
}

function CoreUsageCard({
  id,
  value,
  compact,
}: {
  id: number
  value: number
  compact: boolean
}) {
  const clamped = Math.max(0, Math.min(100, value))

  return (
    <div
      className={`rounded-[10px] border border-border/35 bg-background/20 ${
        compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
      }`}
    >
      <div
        className={`flex items-center justify-between text-foreground/85 ${
          compact ? 'text-[10px]' : 'text-[11px]'
        }`}
      >
        <span>{compact ? `C${id}` : `Core ${id}`}</span>
        <span>{formatPercent(value)}</span>
      </div>
      <div
        className={`overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.62)] ${
          compact ? 'mt-1.5 h-[2px]' : 'mt-2 h-[3px]'
        }`}
      >
        <div
          className="h-full origin-left rounded-full bg-[linear-gradient(90deg,hsl(var(--tv-blue)/0.78),hsl(var(--primary)/0.72))] transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>
    </div>
  )
}

const formatMaybePercent = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? formatPercent(value) : EM_DASH

const formatTemperature = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? `${value}${DEGREE}C` : EM_DASH

export default function PerformanceTab({ info, latest, history }: PerformanceTabProps) {
  const cpuSeries = history.map((sample) => sample.cpu_usage_percent)
  const memorySeries = history.map((sample) => sample.memory_usage_percent)
  const activeCores = latest?.per_core.filter((core) => core.usage_percent >= 10).length ?? 0
  const logicalCores = info?.logical_core_count ?? latest?.per_core.length ?? 0
  const gpuInfos = info?.gpus ?? []
  const coreCount = latest?.per_core.length ?? 0
  const compactCoreCards = coreCount >= 32
  const coreGridMinWidth = coreCount >= 128 ? 70 : coreCount >= 64 ? 78 : coreCount >= 32 ? 92 : 126
  const coreGridMaxHeight = coreCount >= 96 ? 340 : coreCount >= 48 ? 300 : undefined

  return (
    <div className="space-y-3.5">
      <Section
        title="CPU load"
        metricLabel="Current"
        metricValue={formatPercent(latest?.cpu_usage_percent ?? 0)}
        metricToneClass="text-[hsl(var(--tv-blue)/0.9)]"
      >
        <div className="rounded-[11px] border border-border/45 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.16),transparent)] p-3">
          <MonitorSparkline
            values={cpuSeries}
            stroke="hsl(var(--tv-blue) / 0.78)"
            fill="hsl(var(--tv-blue) / 0.05)"
            min={0}
            max={100}
            strokeWidth={1.22}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <StatCard
            label="Active cores"
            value={`${activeCores}/${logicalCores || 0}`}
            detail="Above 10% load"
          />
          <StatCard
            label="CPU model"
            value={info?.cpu_brand || 'Detecting...'}
            detail={
              info?.cpu_frequency_mhz
                ? `${info.cpu_frequency_mhz} MHz nominal`
                : 'Frequency unavailable'
            }
          />
        </div>

        {latest?.per_core.length ? (
          <div className="mt-4 rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.16)] p-3">
            <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/78">
              Core usage
            </div>
            <div
              className={coreGridMaxHeight ? 'overflow-y-auto pr-1' : undefined}
              style={coreGridMaxHeight ? { maxHeight: coreGridMaxHeight } : undefined}
            >
              <div
                className="grid gap-2"
                style={{
                  gridTemplateColumns: `repeat(auto-fill, minmax(${coreGridMinWidth}px, 1fr))`,
                }}
              >
                {latest.per_core.map((core) => (
                  <CoreUsageCard
                    key={core.id}
                    id={core.id}
                    value={core.usage_percent}
                    compact={compactCoreCards}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Section>

      <Section
        title="RAM usage"
        metricLabel="Current"
        metricValue={formatPercent(latest?.memory_usage_percent ?? 0)}
        metricToneClass="text-[hsl(var(--tv-green)/0.92)]"
      >
        <div className="rounded-[11px] border border-border/45 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.16),transparent)] p-3">
          <MonitorSparkline
            values={memorySeries}
            stroke="hsl(var(--tv-green) / 0.8)"
            fill="hsl(var(--tv-green) / 0.05)"
            min={0}
            max={100}
            strokeWidth={1.18}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <StatCard
            label="Used memory"
            value={formatBytes(latest?.memory_used_bytes ?? 0)}
            detail={`of ${formatBytes(latest?.memory_total_bytes ?? info?.total_memory_bytes ?? 0)}`}
          />
          <StatCard
            label="Available"
            value={formatBytes(latest?.memory_available_bytes ?? 0)}
            detail="Free right now"
          />
        </div>
      </Section>

      <Section
        title="GPU load"
        metricLabel="Backend"
        metricValue={info?.gpu_backend || 'n/a'}
        metricToneClass="text-primary/85"
      >
        {info?.gpu_status === 'unavailable' ? (
          <div className="rounded-[11px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3 text-sm text-destructive">
            {info.gpu_error || 'NVML is unavailable on this machine.'}
          </div>
        ) : info?.gpu_status === 'no_devices' || gpuInfos.length === 0 ? (
          <div className="rounded-[11px] border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-4 text-sm text-muted-foreground">
            No NVIDIA GPUs were detected by the backend monitor.
          </div>
        ) : (
          <div className="space-y-3">
            {gpuInfos.map((gpu) => {
              const latestGpu = latest?.gpus.find((item) => item.id === gpu.id) ?? null
              const utilizationSeries = history
                .map(
                  (sample) =>
                    sample.gpus.find((item) => item.id === gpu.id)?.utilization_percent ?? null
                )
                .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))

              return (
                <div
                  key={gpu.id}
                  className="rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.15)] p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-foreground">{gpu.name}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {gpu.uuid || `GPU ${gpu.id}`}
                      </div>
                    </div>
                    <div className="rounded-[10px] border border-border/45 bg-background/20 px-2.5 py-1.5 text-right">
                      <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/72">
                        Load
                      </div>
                      <div className="mt-1 text-lg font-semibold text-foreground">
                        {formatMaybePercent(latestGpu?.utilization_percent)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 rounded-[11px] border border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.14),transparent)] p-3">
                    <MonitorSparkline
                      values={utilizationSeries}
                      stroke="hsl(var(--primary) / 0.78)"
                      fill="hsl(var(--primary) / 0.05)"
                      min={0}
                      max={100}
                      strokeWidth={1.14}
                    />
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <StatCard
                      label="Temperature"
                      value={formatTemperature(latestGpu?.temperature_c)}
                      detail={
                        latestGpu?.fan_speed_percent != null
                          ? `Fan ${latestGpu.fan_speed_percent}%`
                          : 'Fan unavailable'
                      }
                    />
                    <StatCard
                      label="Power"
                      value={formatWatts(latestGpu?.power_watts)}
                      detail={`limit ${formatWatts(latestGpu?.power_limit_watts ?? gpu.power_limit_watts)}`}
                    />
                    <StatCard
                      label="VRAM used"
                      value={formatBytes(latestGpu?.memory_used_bytes)}
                      detail={`of ${formatBytes(latestGpu?.memory_total_bytes ?? gpu.memory_total_bytes)}`}
                    />
                    <StatCard
                      label="VRAM load"
                      value={formatMaybePercent(latestGpu?.memory_utilization_percent)}
                      detail="Current memory usage"
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Section>
    </div>
  )
}
