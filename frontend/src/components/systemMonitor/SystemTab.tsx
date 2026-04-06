import type { SystemMonitorInfo, SystemMonitorSample } from '../../lib/systemMonitor'
import { formatBytes, formatFrequency, formatPercent, formatUptime, formatWatts } from './monitorFormatting'

type SystemTabProps = {
  info: SystemMonitorInfo | null
  latest: SystemMonitorSample | null
}

function InfoRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/30 py-2 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

export default function SystemTab({ info, latest }: SystemTabProps) {
  return (
    <div className="space-y-4">
      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.26)] p-4">
        <div className="section-kicker">System Overview</div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-border/50 bg-background/30 px-3 py-3">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/75">Platform</div>
            <div className="mt-2 text-base font-semibold text-foreground">{info?.platform || 'Unknown'}</div>
            <div className="mt-1 text-xs text-muted-foreground">{info?.os_version || 'OS version unavailable'}</div>
          </div>
          <div className="rounded-2xl border border-border/50 bg-background/30 px-3 py-3">
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/75">Uptime</div>
            <div className="mt-2 text-base font-semibold text-foreground">{formatUptime(latest?.uptime_secs)}</div>
            <div className="mt-1 text-xs text-muted-foreground">Live from Rust sampler</div>
          </div>
        </div>
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] p-4">
        <div className="section-kicker">Processor</div>
        <div className="mt-3 rounded-2xl border border-border/40 bg-background/25 px-3 py-2">
          <InfoRow label="Model" value={info?.cpu_brand || 'Detecting...'} />
          <InfoRow label="Architecture" value={info?.architecture || 'Unknown'} />
          <InfoRow label="Logical cores" value={String(info?.logical_core_count ?? 0)} />
          <InfoRow label="Physical cores" value={String(info?.physical_core_count ?? 'Unknown')} />
          <InfoRow label="Nominal frequency" value={formatFrequency(info?.cpu_frequency_mhz)} />
          <InfoRow label="Current load" value={formatPercent(latest?.cpu_usage_percent)} />
        </div>
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] p-4">
        <div className="section-kicker">Memory</div>
        <div className="mt-3 rounded-2xl border border-border/40 bg-background/25 px-3 py-2">
          <InfoRow label="Total memory" value={formatBytes(info?.total_memory_bytes ?? latest?.memory_total_bytes ?? 0)} />
          <InfoRow label="Used now" value={formatBytes(latest?.memory_used_bytes ?? 0)} />
          <InfoRow label="Available now" value={formatBytes(latest?.memory_available_bytes ?? 0)} />
          <InfoRow label="Usage" value={formatPercent(latest?.memory_usage_percent)} />
        </div>
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
        <div className="section-kicker">Host</div>
        <div className="mt-3 rounded-2xl border border-border/40 bg-background/25 px-3 py-2">
          <InfoRow label="Host name" value={info?.host_name || 'Unavailable'} />
          <InfoRow label="Kernel version" value={info?.kernel_version || 'Unavailable'} />
          <InfoRow label="Channel" value="gateway websocket" />
          <InfoRow label="Collector" value="Rust + sysinfo" />
        </div>
      </section>

      <section className="rounded-[24px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
        <div className="section-kicker">Graphics</div>
        {info?.gpu_status === 'unavailable' ? (
          <div className="mt-3 rounded-2xl border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3 text-sm text-destructive">
            {info.gpu_error || 'NVML is unavailable on this machine.'}
          </div>
        ) : info?.gpus.length ? (
          <div className="mt-3 space-y-3">
            {info.gpus.map((gpu) => {
              const latestGpu = latest?.gpus.find((item) => item.id === gpu.id)
              const gpuLoadLabel = latestGpu?.utilization_percent != null
                ? formatPercent(latestGpu.utilization_percent)
                : '—'
              return (
                <div key={gpu.id} className="rounded-2xl border border-border/40 bg-background/25 px-3 py-3">
                  <div className="text-sm font-semibold text-foreground">{gpu.name}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{gpu.uuid || `GPU ${gpu.id}`}</div>
                  <div className="mt-3 rounded-2xl border border-border/30 bg-background/20 px-3 py-1">
                    <InfoRow label="Current load" value={gpuLoadLabel} />
                    <InfoRow label="Temperature" value={latestGpu?.temperature_c != null ? `${latestGpu.temperature_c}°C` : '—'} />
                    <InfoRow label="Power" value={formatWatts(latestGpu?.power_watts)} />
                    <InfoRow label="Power limit" value={formatWatts(latestGpu?.power_limit_watts ?? gpu.power_limit_watts)} />
                    <InfoRow label="VRAM total" value={formatBytes(gpu.memory_total_bytes)} />
                    <InfoRow label="VRAM used" value={formatBytes(latestGpu?.memory_used_bytes)} />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.2)] px-4 py-4 text-sm text-muted-foreground">
            No NVIDIA GPUs were detected by the backend monitor.
          </div>
        )}
      </section>
    </div>
  )
}
