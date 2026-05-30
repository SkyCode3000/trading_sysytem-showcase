import {
  Activity,
  Clock3,
  Cpu,
  Database,
  FolderOpen,
  HardDrive,
  MemoryStick,
  RefreshCw,
  Server,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type {
  AdminDirectoryResource,
  AdminResourceSnapshotResponse,
} from '../../../lib/apiTypes'
import type { SystemMonitorProjectProcess } from '../../../lib/systemMonitor'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import {
  EmptyBlock,
  LoadingBlock,
  MetricCard,
  SectionTitle,
  StatusBanner,
} from './AdminPrimitives'
import {
  formatBytes,
  formatPercent as formatMonitorPercent,
  formatUpdatedAgo,
  formatUptime,
} from '../../systemMonitor/monitorFormatting'
import { useSystemMonitorFeed } from '../../systemMonitor/useSystemMonitorFeed'

const SNAPSHOT_REFRESH_MS = 60_000

const formatCount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat().format(value)
    : '0'

const formatDateTime = (value?: string | null) => {
  if (!value) return 'n/a'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value))
}

const roleLabel = (value: string) => value.replace(/[_-]/g, ' ')

const commandLabel = (process: SystemMonitorProjectProcess) =>
  process.command?.length ? process.command.join(' ') : process.executable || process.name

const topStorageBytes = (directories: AdminDirectoryResource[]) =>
  directories
    .filter((item) => item.key !== 'project.root')
    .reduce((total, item) => total + item.size_bytes, 0)

export default function ResourcesPanel() {
  const [snapshot, setSnapshot] = useState<AdminResourceSnapshotResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [monitorErrorDismissed, setMonitorErrorDismissed] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const { connected, error: monitorError, latest } = useSystemMonitorFeed()

  const loadSnapshot = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setSnapshot(await api.adminResourceSnapshot())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load resource snapshot')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSnapshot()
    const snapshotTimer = window.setInterval(() => void loadSnapshot(), SNAPSHOT_REFRESH_MS)
    const clockTimer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => {
      window.clearInterval(snapshotTimer)
      window.clearInterval(clockTimer)
    }
  }, [loadSnapshot])

  useEffect(() => {
    setMonitorErrorDismissed(false)
  }, [monitorError])

  const directories = useMemo(
    () =>
      [...(snapshot?.directories ?? [])].sort(
        (left, right) =>
          Number(right.exists) - Number(left.exists) ||
          right.size_bytes - left.size_bytes ||
          left.label.localeCompare(right.label),
      ),
    [snapshot?.directories],
  )
  const databaseTables = snapshot?.database?.tables ?? []
  const liveProcesses = latest?.project_processes ?? []
  const snapshotProcesses = snapshot?.project_processes ?? []
  const projectProcesses = liveProcesses.length > 0 ? liveProcesses : snapshotProcesses
  const projectTotals =
    liveProcesses.length > 0
      ? latest?.project_totals ?? null
      : snapshot?.project_totals ?? latest?.project_totals ?? null
  const processSource = liveProcesses.length > 0 ? 'live' : snapshotProcesses.length > 0 ? 'snapshot' : 'waiting'
  const liveLabel = latest?.timestamp
    ? formatUpdatedAgo(latest.timestamp, now)
    : connected
      ? 'collecting'
      : 'waiting'

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <SectionTitle icon={Server} label="Resources" />
              <span
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                  connected
                    ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                    : 'border-border/60 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground',
                )}
              >
                {liveLabel}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Snapshot {formatDateTime(snapshot?.generated_at)}</span>
              <span>Scan {snapshot?.scan_duration_ms ?? 0} ms</span>
              <span className="break-all">Runtime {snapshot?.runtime_root ?? 'n/a'}</span>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadSnapshot()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
            Refresh
          </Button>
        </div>
      </section>

      {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
      {monitorError && !monitorErrorDismissed ? (
        <StatusBanner tone="danger" message={monitorError} onClose={() => setMonitorErrorDismissed(true)} />
      ) : null}

      <div className="grid gap-3 md:grid-cols-5">
        <MetricCard
          label="Project CPU"
          value={formatMonitorPercent(projectTotals?.normalized_cpu_usage_percent ?? 0)}
          icon={Cpu}
          tone={(projectTotals?.normalized_cpu_usage_percent ?? 0) > 80 ? 'danger' : 'default'}
        />
        <MetricCard
          label="Project RAM"
          value={formatBytes(projectTotals?.memory_bytes ?? 0)}
          icon={MemoryStick}
        />
        <MetricCard
          label="Processes"
          value={projectTotals?.process_count ?? projectProcesses.length}
          icon={Activity}
        />
        <MetricCard
          label="Known storage"
          value={formatBytes(topStorageBytes(directories))}
          icon={HardDrive}
        />
        <MetricCard
          label="Database"
          value={formatBytes(snapshot?.database?.total_size_bytes ?? 0)}
          icon={Database}
        />
      </div>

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
        {projectProcesses.length === 0 ? (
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
                {projectProcesses.map((process) => (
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

      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <SectionTitle icon={FolderOpen} label="Storage" />
          <div className="text-xs text-muted-foreground">{directories.length} paths</div>
        </div>
        {loading && !snapshot ? (
          <LoadingBlock label="Scanning resources" />
        ) : directories.length === 0 ? (
          <EmptyBlock label="No storage data" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="border-b border-border/60 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-semibold">Path</th>
                  <th className="px-3 py-2 text-right font-semibold">Size</th>
                  <th className="px-3 py-2 text-right font-semibold">Files</th>
                  <th className="px-3 py-2 text-right font-semibold">Dirs</th>
                  <th className="px-3 py-2 font-semibold">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {directories.map((item) => (
                  <tr key={item.key} className="align-top hover:bg-[hsl(var(--surface-soft)/0.22)]">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-foreground">{item.label}</div>
                      <div className="mt-1 max-w-[620px] truncate text-[11px] text-muted-foreground" title={item.path}>
                        {item.path}
                      </div>
                      {item.error ? (
                        <div className="mt-1 max-w-[620px] truncate text-[11px] text-destructive" title={item.error}>
                          {item.error}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-foreground">{formatBytes(item.size_bytes)}</td>
                    <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(item.file_count)}</td>
                    <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(item.directory_count)}</td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[11px]',
                          item.exists
                            ? 'border-primary/22 bg-primary/10 text-primary'
                            : 'border-border/60 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
                        )}
                      >
                        {item.exists ? 'exists' : 'missing'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
          <SectionTitle icon={Database} label="Database tables" />
          <div className="text-xs text-muted-foreground">
            {snapshot?.database?.database_name ?? 'database'} / {snapshot?.database?.table_count ?? 0} tables
          </div>
        </div>
        {snapshot?.database?.error ? (
          <div className="border-b border-border/60 px-4 py-3 text-sm text-destructive">
            {snapshot.database.error}
          </div>
        ) : null}
        {loading && !snapshot ? (
          <LoadingBlock label="Loading database sizes" />
        ) : databaseTables.length === 0 ? (
          <EmptyBlock label="No database table data" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-border/60 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-semibold">Table</th>
                  <th className="px-3 py-2 text-right font-semibold">Total</th>
                  <th className="px-3 py-2 text-right font-semibold">Heap</th>
                  <th className="px-3 py-2 text-right font-semibold">Indexes</th>
                  <th className="px-3 py-2 text-right font-semibold">Live rows</th>
                  <th className="px-3 py-2 text-right font-semibold">Dead rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {databaseTables.map((table) => (
                  <tr
                    key={`${table.schema}.${table.table}`}
                    className="align-top hover:bg-[hsl(var(--surface-soft)/0.22)]"
                  >
                    <td className="px-4 py-3 font-medium text-foreground">
                      {table.schema}.{table.table}
                    </td>
                    <td className="px-3 py-3 text-right font-medium text-foreground">
                      {formatBytes(table.total_size_bytes)}
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground">
                      {formatBytes(table.heap_size_bytes)}
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground">
                      {formatBytes(table.index_size_bytes)}
                    </td>
                    <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(table.live_rows)}</td>
                    <td className="px-3 py-3 text-right text-muted-foreground">{formatCount(table.dead_rows)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
