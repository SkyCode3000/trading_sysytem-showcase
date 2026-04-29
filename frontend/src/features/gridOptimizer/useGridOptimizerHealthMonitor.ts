import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type OptimizerHealthSnapshotSummary } from '../../lib/api'

export default function useGridOptimizerHealthMonitor(refreshToken?: string | null) {
  const [snapshots, setSnapshots] = useState<OptimizerHealthSnapshotSummary[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastRefreshTokenRef = useRef<string | null>(null)

  const loadSnapshots = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const response = await api.optimizerHealthSnapshots(80)
      setSnapshots(response.snapshots)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load health snapshots')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSnapshots()
  }, [loadSnapshots])

  useEffect(() => {
    if (!refreshToken || lastRefreshTokenRef.current === refreshToken) return
    lastRefreshTokenRef.current = refreshToken
    void loadSnapshots()
  }, [loadSnapshots, refreshToken])

  return {
    snapshots,
    isLoading,
    error,
    refresh: loadSnapshots,
  }
}
