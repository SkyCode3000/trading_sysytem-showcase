import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  type BotResponse,
  type OptimizerHealthPolicyActionSummary,
  type OptimizerHealthPolicySummary,
  type OptimizerHealthPolicyUpsertRequest,
  type OptimizerHealthSnapshotSummary,
} from '../../lib/api'

export default function useGridOptimizerHealthMonitor(refreshToken?: string | null) {
  const [snapshots, setSnapshots] = useState<OptimizerHealthSnapshotSummary[]>([])
  const [policies, setPolicies] = useState<OptimizerHealthPolicySummary[]>([])
  const [actions, setActions] = useState<OptimizerHealthPolicyActionSummary[]>([])
  const [bots, setBots] = useState<BotResponse[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSavingPolicy, setIsSavingPolicy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const lastRefreshTokenRef = useRef<string | null>(null)

  const loadMonitor = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [snapshotResponse, policyResponse, botResponse] = await Promise.all([
        api.optimizerHealthSnapshots(80),
        api.optimizerHealthPolicies(),
        api.listBots(),
      ])
      setSnapshots(snapshotResponse.snapshots)
      setPolicies(policyResponse.policies)
      setActions(policyResponse.actions)
      setBots(botResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load health monitor')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadMonitor()
  }, [loadMonitor])

  useEffect(() => {
    if (!refreshToken || lastRefreshTokenRef.current === refreshToken) return
    lastRefreshTokenRef.current = refreshToken
    void loadMonitor()
  }, [loadMonitor, refreshToken])

  const savePolicy = useCallback(async (request: OptimizerHealthPolicyUpsertRequest) => {
    setIsSavingPolicy(true)
    setError(null)
    try {
      const saved = await api.optimizerUpsertHealthPolicy(request)
      setPolicies((prev) => {
        const filtered = prev.filter((policy) => policy.id !== saved.id && policy.schedule_id !== saved.schedule_id)
        return [saved, ...filtered].sort((lhs, rhs) => rhs.updated_at - lhs.updated_at)
      })
      return saved
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save health policy')
      return null
    } finally {
      setIsSavingPolicy(false)
    }
  }, [])

  return {
    snapshots,
    policies,
    actions,
    bots,
    isLoading,
    isSavingPolicy,
    error,
    refresh: loadMonitor,
    savePolicy,
  }
}
