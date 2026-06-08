import type { AdminDirectoryResource, AdminResourceSnapshotResponse } from '../../../lib/apiTypes'
import type { SystemMonitorSample } from '../../../lib/systemMonitor'
import { formatUpdatedAgo } from '../../systemMonitor/monitorFormatting'

export const SNAPSHOT_REFRESH_MS = 60_000

export const formatCount = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat().format(value)
    : '0'

export const formatDateTime = (value?: string | null) => {
  if (!value) return 'n/a'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(value))
}

export const roleLabel = (value: string) => value.replace(/[_-]/g, ' ')

export const commandLabel = (process: { command?: string[]; executable?: string | null; name: string }) =>
  process.command?.length ? process.command.join(' ') : process.executable || process.name

export const sortDirectories = (directories: AdminDirectoryResource[]) =>
  [...directories].sort(
    (left, right) =>
      Number(right.exists) - Number(left.exists) ||
      right.size_bytes - left.size_bytes ||
      left.label.localeCompare(right.label),
  )

export const topStorageBytes = (directories: AdminDirectoryResource[]) =>
  directories
    .filter((item) => item.key !== 'project.root')
    .reduce((total, item) => total + item.size_bytes, 0)

export function buildProcessPanelData(
  snapshot: AdminResourceSnapshotResponse | null,
  latest: SystemMonitorSample | null | undefined,
  connected: boolean,
  now: number,
) {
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

  return {
    liveLabel,
    processSource,
    projectProcesses,
    projectTotals,
  }
}
