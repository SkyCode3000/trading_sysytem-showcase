import type { ReactNode } from 'react'
import type { SystemMonitorInfo, SystemMonitorSample } from '../../lib/systemMonitor'
import {
  formatBytes,
  formatFrequency,
  formatPercent,
  formatUptime,
  formatWatts,
} from './monitorFormatting'

type SystemTabProps = {
  info: SystemMonitorInfo | null
  latest: SystemMonitorSample | null
}

const EM_DASH = '\u2014'
const DEGREE = '\u00B0'

function Section({
  title,
  children,
  aside,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <section className="rounded-[15px] border border-border/55 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.18),hsl(var(--surface-soft)/0.1))] p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[13px] font-semibold text-foreground">{title}</h3>
        {aside}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  )
}

function SummaryCard({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail?: string
}) {
  return (
    <div className="rounded-[11px] border border-border/55 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/78">
        {label}
      </div>
      <div className="mt-1.5 break-words text-[1rem] font-semibold leading-5 text-foreground">{value}</div>
      {detail ? <div className="mt-1 text-xs text-muted-foreground">{detail}</div> : null}
    </div>
  )
}

function InfoRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/28 py-2.5 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

export default function SystemTab({ info, latest }: SystemTabProps) {
  const gpuBackend = info?.gpu_backend || 'n/a'

  return (
    <div className="space-y-3.5">
      <Section title="Overview">
        <div className="grid grid-cols-2 gap-3">
          <SummaryCard
            label="Platform"
            value={info?.platform || 'Unknown'}
            detail={info?.os_version || 'OS version unavailable'}
          />
          <SummaryCard
            label="Uptime"
            value={formatUptime(latest?.uptime_secs)}
            detail={info?.host_name || 'Host unavailable'}
          />
          <SummaryCard
            label="CPU"
            value={info?.cpu_brand || 'Detecting...'}
            detail={`${info?.logical_core_count ?? 0} logical cores`}
          />
          <SummaryCard
            label="Memory"
            value={formatBytes(info?.total_memory_bytes ?? latest?.memory_total_bytes ?? 0)}
            detail={formatPercent(latest?.memory_usage_percent)}
          />
        </div>
      </Section>

      <Section title="Processor">
        <div className="rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-1.5">
          <InfoRow label="Model" value={info?.cpu_brand || 'Detecting...'} />
          <InfoRow label="Architecture" value={info?.architecture || 'Unknown'} />
          <InfoRow label="Logical cores" value={String(info?.logical_core_count ?? 0)} />
          <InfoRow label="Physical cores" value={String(info?.physical_core_count ?? 'Unknown')} />
          <InfoRow label="Nominal frequency" value={formatFrequency(info?.cpu_frequency_mhz)} />
          <InfoRow label="Current load" value={formatPercent(latest?.cpu_usage_percent)} />
        </div>
      </Section>

      <Section title="Memory">
        <div className="rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-1.5">
          <InfoRow
            label="Total memory"
            value={formatBytes(info?.total_memory_bytes ?? latest?.memory_total_bytes ?? 0)}
          />
          <InfoRow label="Used now" value={formatBytes(latest?.memory_used_bytes ?? 0)} />
          <InfoRow
            label="Available now"
            value={formatBytes(latest?.memory_available_bytes ?? 0)}
          />
          <InfoRow label="Usage" value={formatPercent(latest?.memory_usage_percent)} />
        </div>
      </Section>

      <Section title="Host">
        <div className="rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-1.5">
          <InfoRow label="Host name" value={info?.host_name || 'Unavailable'} />
          <InfoRow label="Kernel version" value={info?.kernel_version || 'Unavailable'} />
        </div>
      </Section>

      <Section
        title="Graphics"
        aside={
          <div className="rounded-full border border-border/55 bg-background/24 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/85">
            {gpuBackend}
          </div>
        }
      >
        {info?.gpu_status === 'unavailable' ? (
          <div className="rounded-[11px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3 text-sm text-destructive">
            {info.gpu_error || 'NVML is unavailable on this machine.'}
          </div>
        ) : info?.gpus.length ? (
          <div className="space-y-3">
            {info.gpus.map((gpu) => {
              const latestGpu = latest?.gpus.find((item) => item.id === gpu.id)
              const gpuLoadLabel =
                latestGpu?.utilization_percent != null
                  ? formatPercent(latestGpu.utilization_percent)
                  : EM_DASH
              const gpuTemperature =
                latestGpu?.temperature_c != null
                  ? `${latestGpu.temperature_c}${DEGREE}C`
                  : EM_DASH

              return (
                <div
                  key={gpu.id}
                  className="rounded-[11px] border border-border/45 bg-[hsl(var(--surface-soft)/0.16)] p-3"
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
                        {gpuLoadLabel}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <SummaryCard
                      label="Temperature"
                      value={gpuTemperature}
                      detail={
                        latestGpu?.fan_speed_percent != null
                          ? `Fan ${latestGpu.fan_speed_percent}%`
                          : 'Fan unavailable'
                      }
                    />
                    <SummaryCard
                      label="Power"
                      value={formatWatts(latestGpu?.power_watts)}
                      detail={`limit ${formatWatts(latestGpu?.power_limit_watts ?? gpu.power_limit_watts)}`}
                    />
                    <SummaryCard
                      label="VRAM total"
                      value={formatBytes(gpu.memory_total_bytes)}
                      detail="Video memory capacity"
                    />
                    <SummaryCard
                      label="VRAM used"
                      value={formatBytes(latestGpu?.memory_used_bytes)}
                      detail={`usage ${latestGpu?.memory_utilization_percent != null ? formatPercent(latestGpu.memory_utilization_percent) : EM_DASH}`}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="rounded-[11px] border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-4 text-sm text-muted-foreground">
            No NVIDIA GPUs were detected by the backend monitor.
          </div>
        )}
      </Section>
    </div>
  )
}
