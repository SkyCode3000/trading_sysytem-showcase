import { Activity, Clock3 } from 'lucide-react'
import type { SystemMonitorProjectProcess, SystemMonitorProjectTotals } from '../../../lib/systemMonitor'
import { EmptyBlock, SectionTitle } from './AdminPrimitives'
import {
  formatBytes,
  formatPercent as formatMonitorPercent,
  formatUptime,
} from '../../systemMonitor/monitorFormatting'
import { commandLabel, roleLabel } from './resourcesPanelModel'

type ResourceProcessesSectionProps = {
  connected: boolean
  processSource: string
  processes: SystemMonitorProjectProcess[]
  projectTotals: SystemMonitorProjectTotals | null
}

export function ResourceProcessesSection({
  connected,
  processSource,
  processes,
  projectTotals,
}: ResourceProcessesSectionProps) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
        <div className="min-w-0">
          <SectionTitle icon={Activity} label="Application processes" />
          <div className="mt-1 text-xs text-muted-foreground">
            API, workers, sidecars, collector, and dev frontend tooling only
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className="rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-2 py-0.5">
            {processSource}
          </span>
          <span>Raw CPU {formatMonitorPercent(projectTotals?.cpu_usage_percent ?? 0)}</span>
        </div>
      </div>
      {processes.length === 0 ? (
        <EmptyBlock label={connected ? 'Collecting application process sample' : 'No application process sample yet'} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1060px] text-left text-xs">
            <thead className="border-b border-border/60 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-semibold">Process</th>
                <th className="px-3 py-2 font-semibold">Role</th>
                <th className="px-3 py-2 text-right font-semibold">CPU</th>
                <th className="px-3 py-2 text-right font-semibold">RAM</th>
                <th className="px-3 py-2 text-right font-semibold">Virtual</th>
                <th className="px-3 py-2 text-right font-semibold">I/O</th>
                <th className="px-3 py-2 font-semibold">Status</th>
                <th className="px-3 py-2 font-semibold">Command</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {processes.map((process) => (
                <tr key={process.pid} className="align-top hover:bg-[hsl(var(--surface-soft)/0.22)]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-foreground">{process.name}</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      PID {process.pid}
                      {process.parent_pid ? ` / PPID ${process.parent_pid}` : ''}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock3 size={11} />
                      {formatUptime(process.run_time_secs)}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <span className="inline-flex rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-2 py-0.5 text-[11px] text-foreground">
                      {roleLabel(process.role)}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right font-medium text-foreground">
                    {formatMonitorPercent(process.cpu_usage_percent)}
                  </td>
                  <td className="px-3 py-3 text-right text-foreground">{formatBytes(process.memory_bytes)}</td>
                  <td className="px-3 py-3 text-right text-muted-foreground">
                    {formatBytes(process.virtual_memory_bytes)}
                  </td>
                  <td className="px-3 py-3 text-right text-muted-foreground">
                    <div>R {formatBytes(process.disk_read_bytes)}</div>
                    <div>W {formatBytes(process.disk_written_bytes)}</div>
                  </td>
                  <td className="px-3 py-3 text-muted-foreground">{process.status}</td>
                  <td className="px-3 py-3">
                    <div className="max-w-[360px] truncate text-foreground" title={commandLabel(process)}>
                      {commandLabel(process)}
                    </div>
                    {process.cwd ? (
                      <div className="mt-1 max-w-[360px] truncate text-[11px] text-muted-foreground" title={process.cwd}>
                        {process.cwd}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
