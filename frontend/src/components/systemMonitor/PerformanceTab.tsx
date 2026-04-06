import type { SystemMonitorInfo, SystemMonitorSample } from '../../lib/systemMonitor'
import MonitorSparkline from './MonitorSparkline'
import { formatBytes, formatPercent, formatWatts } from './monitorFormatting'

type PerformanceTabProps = {
  info: SystemMonitorInfo | null
  latest: SystemMonitorSample | null
  history: SystemMonitorSample[]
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
    <div className="rounded-2xl border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
        {label}
      </div>
      <div className="mt-2 text-lg font-semibold text-foreground">{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
    </div>
  )
}

export default function PerformanceTab({ info, latest, history }: PerformanceTabProps) {
  const cpuSeries = history.map((sample) => sample.cpu_usage_percent)
  const memorySeries = history.map((sample) => sample.memory_usage_percent)
  const activeCores = latest?.per_core.filter((core) => core.usage_percent >= 10).length ?? 0
  const logicalCores = info?.logical_core_count ?? latest?.per_core.length ?? 0
  const gpuInfos = info?.gpus ?? []

  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.26)] p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="section-kicker">CPU Performance</div>
            <h3 className="mt-2 text-sm font-semibold text-foreground">Live processor load</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              One Rust sampler feeds the whole app and only works while this panel is open.
            </p>
          </div>
          <div className="rounded-2xl border border-[hsl(var(--tv-blue)/0.22)] bg-[hsl(var(--tv-blue)/0.12)] px-3 py-2 text-right">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[hsl(var(--tv-blue))]">
              Current
            </div>
            <div className="mt-1 text-xl font-semibold text-foreground">
              {formatPercent(latest?.cpu_usage_percent ?? 0)}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-border/50 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.26),transparent)] p-3">
          <MonitorSparkline
            values={cpuSeries}
            stroke="hsl(var(--tv-blue))"
            fill="hsl(var(--tv-blue) / 0.14)"
            min={0}
            max={100}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <StatCard
            label="Active cores"
            value={`${activeCores}/${logicalCores || 0}`}
            detail="Cores above 10% usage"
          />
          <StatCard
            label="CPU model"
            value={info?.cpu_brand || 'Detecting...'}
            detail={info?.cpu_frequency_mhz ? `${info.cpu_frequency_mhz} MHz nominal` : 'Frequency unavailable'}
          />
        </div>

        {latest?.per_core.length ? (
          <div className="mt-4 rounded-2xl border border-border/50 bg-[hsl(var(--surface-soft)/0.22)] p-3">
            <div className="mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/80">
              Core usage
            </div>
            <div className="grid grid-cols-2 gap-2">
              {latest.per_core.map((core) => (
                <div key={core.id} className="rounded-xl border border-border/40 bg-background/30 px-2 py-2">
                  <div className="flex items-center justify-between text-[11px] text-foreground/85">
                    <span>Core {core.id}</span>
                    <span>{formatPercent(core.usage_percent)}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.8)]">
                    <div
                      className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--tv-blue)),hsl(var(--primary)))]"
                      style={{ width: `${Math.max(0, Math.min(100, core.usage_percent))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.26)] p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="section-kicker">Memory Usage</div>
            <h3 className="mt-2 text-sm font-semibold text-foreground">Live RAM pressure</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Snapshot and rolling history arrive through the same gateway websocket as the rest of the app.
            </p>
          </div>
          <div className="rounded-2xl border border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.12)] px-3 py-2 text-right">
            <div className="text-[10px] uppercase tracking-[0.18em] text-[hsl(var(--tv-green))]">
              Current
            </div>
            <div className="mt-1 text-xl font-semibold text-foreground">
              {formatPercent(latest?.memory_usage_percent ?? 0)}
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-border/50 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.26),transparent)] p-3">
          <MonitorSparkline
            values={memorySeries}
            stroke="hsl(var(--tv-green))"
            fill="hsl(var(--tv-green) / 0.12)"
            min={0}
            max={100}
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
            detail="Instantly refreshed by backend sampler"
          />
        </div>
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.26)] p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="section-kicker">GPU Performance</div>
            <h3 className="mt-2 text-sm font-semibold text-foreground">Live graphics telemetry</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              NVIDIA metrics are collected in Rust through NVML and merged into the same live stream.
            </p>
          </div>
          <div className="rounded-2xl border border-primary/20 bg-[hsl(var(--primary)/0.12)] px-3 py-2 text-right">
            <div className="text-[10px] uppercase tracking-[0.18em] text-primary">
              Backend
            </div>
            <div className="mt-1 text-sm font-semibold text-foreground">
              {info?.gpu_backend ?? 'n/a'}
            </div>
          </div>
        </div>

        {info?.gpu_status === 'unavailable' ? (
          <div className="mt-4 rounded-2xl border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3 text-sm text-destructive">
            {info.gpu_error || 'NVML is unavailable on this machine.'}
          </div>
        ) : info?.gpu_status === 'no_devices' || gpuInfos.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-4 py-4 text-sm text-muted-foreground">
            No NVIDIA GPUs were detected by the backend monitor.
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {gpuInfos.map((gpu) => {
              const latestGpu = latest?.gpus.find((item) => item.id === gpu.id) ?? null
              const utilizationSeries = history
                .map((sample) => sample.gpus.find((item) => item.id === gpu.id)?.utilization_percent ?? null)
                .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
              const gpuLoadLabel = latestGpu?.utilization_percent != null
                ? formatPercent(latestGpu.utilization_percent)
                : '—'
              const gpuMemoryLoadLabel = latestGpu?.memory_utilization_percent != null
                ? formatPercent(latestGpu.memory_utilization_percent)
                : '—'
              return (
                <div key={gpu.id} className="rounded-2xl border border-border/50 bg-[hsl(var(--surface-soft)/0.22)] p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-foreground">{gpu.name}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {gpu.uuid || `GPU ${gpu.id}`}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border/50 bg-background/30 px-2.5 py-1.5 text-right">
                      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">Load</div>
                      <div className="mt-1 text-lg font-semibold text-foreground">
                        {gpuLoadLabel}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 rounded-2xl border border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.2),transparent)] p-3">
                    <MonitorSparkline
                      values={utilizationSeries}
                      stroke="hsl(var(--primary))"
                      fill="hsl(var(--primary) / 0.12)"
                      min={0}
                      max={100}
                    />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <StatCard
                      label="Temperature"
                      value={latestGpu?.temperature_c != null ? `${latestGpu.temperature_c}°C` : '—'}
                      detail={latestGpu?.fan_speed_percent != null ? `Fan ${latestGpu.fan_speed_percent}%` : 'Fan unavailable'}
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
                      value={gpuMemoryLoadLabel}
                      detail="Derived from live memory usage"
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
        <div className="section-kicker">Monitoring Controls</div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <StatCard
            label="Transport"
            value="/v1/ws"
            detail="Reused gateway socket"
          />
          <StatCard
            label="History depth"
            value={`${history.length}`}
            detail="Rolling samples currently buffered"
          />
        </div>
      </section>
    </div>
  )
}
