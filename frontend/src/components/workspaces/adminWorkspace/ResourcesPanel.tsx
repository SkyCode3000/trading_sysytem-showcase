import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type { AdminResourceSnapshotResponse } from '../../../lib/apiTypes'
import { StatusBanner } from './AdminPrimitives'
import { ResourceDatabaseSection } from './ResourceDatabaseSection'
import { ResourceProcessesSection } from './ResourceProcessesSection'
import { ResourceStorageSection } from './ResourceStorageSection'
import { ResourcesMetricGrid } from './ResourcesMetricGrid'
import { ResourcesPanelHeader } from './ResourcesPanelHeader'
import {
  buildProcessPanelData,
  SNAPSHOT_REFRESH_MS,
  sortDirectories,
} from './resourcesPanelModel'
import { useSystemMonitorFeed } from '../../systemMonitor/useSystemMonitorFeed'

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

  const directories = useMemo(() => sortDirectories(snapshot?.directories ?? []), [snapshot?.directories])
  const { liveLabel, processSource, projectProcesses, projectTotals } = useMemo(
    () => buildProcessPanelData(snapshot, latest, connected, now),
    [connected, latest, now, snapshot],
  )
  const initialLoading = loading && !snapshot

  return (
    <div className="space-y-4">
      <ResourcesPanelHeader
        connected={connected}
        liveLabel={liveLabel}
        loading={loading}
        onRefresh={() => void loadSnapshot()}
        snapshot={snapshot}
      />

      {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
      {monitorError && !monitorErrorDismissed ? (
        <StatusBanner tone="danger" message={monitorError} onClose={() => setMonitorErrorDismissed(true)} />
      ) : null}

      <ResourcesMetricGrid
        databaseTotalBytes={snapshot?.database?.total_size_bytes}
        directories={directories}
        processCount={projectProcesses.length}
        projectTotals={projectTotals}
      />
      <ResourceProcessesSection
        connected={connected}
        processSource={processSource}
        processes={projectProcesses}
        projectTotals={projectTotals}
      />
      <ResourceStorageSection directories={directories} initialLoading={initialLoading} />
      <ResourceDatabaseSection database={snapshot?.database} initialLoading={initialLoading} />
    </div>
  )
}
