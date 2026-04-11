import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { API_BASE_URL, api, type StrategyCompileStatus } from '../../lib/api'
import { useAppEventsStore } from '../../store/appEventsStore'

type StrategyRef = {
  id: string
  name: string
} | null

type UseStrategyCompileStatusOptions = {
  autoQueue?: boolean
}

const isActiveStatus = (value?: string | null) => value === 'queued' || value === 'running'
const isStaleBacktestCompatFailure = (status: StrategyCompileStatus | null) => {
  if (!status || status.cuda_ready) return false
  const reason = (status.cuda_reason ?? '').toLowerCase()
  return (
    reason.includes('full native backtest mode is designed') ||
    reason.includes('one-shot backtest entrypoint is not wired yet')
  )
}

export default function useStrategyCompileStatus(
  strategy: StrategyRef,
  options: UseStrategyCompileStatusOptions = {},
) {
  const { autoQueue = true } = options
  const liveStatus = useAppEventsStore((state) =>
    strategy?.id ? state.strategyCompiles[strategy.id] ?? null : null
  )
  const [status, setStatus] = useState<StrategyCompileStatus | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoQueuedRef = useRef<Set<string>>(new Set())
  const requestSeqRef = useRef(0)

  const load = useCallback(async () => {
    const requestSeq = requestSeqRef.current + 1
    requestSeqRef.current = requestSeq
    if (!strategy?.id) {
      setStatus(null)
      setError(null)
      setIsLoading(false)
      return null
    }
    setIsLoading(true)
    setError(null)
    const strategyId = strategy.id
    try {
      const current = await api.getScriptCompileStatus(strategyId)
      if (requestSeqRef.current !== requestSeq) return null
      setStatus(current)
      if (
        autoQueue &&
        (current.status === 'not_started' || isStaleBacktestCompatFailure(current)) &&
        !autoQueuedRef.current.has(strategyId)
      ) {
        autoQueuedRef.current.add(strategyId)
        const queued = await api.queueStrategyCompile(strategyId)
        if (requestSeqRef.current !== requestSeq) return null
        setStatus(queued)
        return queued
      }
      return current
    } catch (err) {
      if (requestSeqRef.current !== requestSeq) return null
      setError(err instanceof Error ? err.message : 'Failed to load compile status')
      return null
    } finally {
      if (requestSeqRef.current === requestSeq) {
        setIsLoading(false)
      }
    }
  }, [autoQueue, strategy?.id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!strategy?.id || !isActiveStatus(status?.status)) return
    const timer = window.setInterval(() => {
      void load()
    }, 1500)
    return () => window.clearInterval(timer)
  }, [load, status?.status, strategy?.id])

  useEffect(() => {
    if (!liveStatus || !strategy?.id || liveStatus.strategy_id !== strategy.id) return
    setStatus((prev) => ({
      ...(prev ?? {
        job_id: liveStatus.job_id,
        strategy_id: liveStatus.strategy_id,
        strategy_name: liveStatus.strategy_name,
        version: liveStatus.version,
        created_at: liveStatus.created_at,
        updated_at: liveStatus.updated_at,
        status: liveStatus.status,
        stage: liveStatus.stage,
        cuda_ready: liveStatus.cuda_ready,
        cuda_fast_ready: liveStatus.cuda_fast_ready,
        artifacts: [],
      }),
      ...liveStatus,
      artifacts: liveStatus.artifacts ?? prev?.artifacts ?? [],
    }))
    setError(null)
  }, [liveStatus, strategy?.id])

  const artifacts = useMemo(
    () =>
      (status?.artifacts ?? []).map((artifact) => ({
        ...artifact,
        href: artifact.download_url.startsWith('http')
          ? artifact.download_url
          : `${API_BASE_URL}${artifact.download_url}`,
      })),
    [status?.artifacts]
  )

  return {
    status,
    artifacts,
    isLoading,
    error,
    reload: load,
  }
}
