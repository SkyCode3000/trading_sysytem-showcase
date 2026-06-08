import { Activity, Cpu, Database, HardDrive, MemoryStick } from 'lucide-react'
import type { AdminDirectoryResource } from '../../../lib/apiTypes'
import type { SystemMonitorProjectTotals } from '../../../lib/systemMonitor'
import { MetricCard } from './AdminPrimitives'
import { formatBytes, formatPercent as formatMonitorPercent } from '../../systemMonitor/monitorFormatting'
import { topStorageBytes } from './resourcesPanelModel'

type ResourcesMetricGridProps = {
  databaseTotalBytes?: number | null
  directories: AdminDirectoryResource[]
  processCount: number
  projectTotals: SystemMonitorProjectTotals | null
}

export function ResourcesMetricGrid({
  databaseTotalBytes,
  directories,
  processCount,
  projectTotals,
}: ResourcesMetricGridProps) {
  return (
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
      <MetricCard label="Processes" value={projectTotals?.process_count ?? processCount} icon={Activity} />
      <MetricCard label="Known storage" value={formatBytes(topStorageBytes(directories))} icon={HardDrive} />
      <MetricCard label="Database" value={formatBytes(databaseTotalBytes ?? 0)} icon={Database} />
    </div>
  )
}
