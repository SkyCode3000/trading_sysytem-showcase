import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { API_BASE_URL, api, type ScriptCompileStatus } from '../../lib/api'
import { useAppEventsStore } from '../../store/appEventsStore'

type ScriptRef = {
  id: string
  name: string
} | null

type UseScriptCompileStatusOptions = {
  autoQueue?: boolean
}

const isActiveStatus = (value?: string | null) => value === 'queued' || value === 'running'
const isStaleBacktestCompatFailure = (status: ScriptCompileStatus | null) => {
  if (!status || status.cuda_ready) return false
  const reason = (status.cuda_reason ?? '').toLowerCase()
  return (
    reason.includes('full native backtest mode is designed') ||
    reason.includes('one-shot backtest entrypoint is not wired yet')
  )
}

export default function useScriptCompileStatus(
  script: ScriptRef,
  options: UseScriptCompileStatusOptions = {},
) {
  const { autoQueue = true } = options
  const liveStatus = useAppEventsStore((state) =>
    script?.id ? state.scriptCompiles[script.id] ?? null : null
  )
  const [status, setStatus] = useState<ScriptCompileStatus | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const autoQueuedRef = useRef<Set<string>>(new Set())
  const requestSeqRef = useRef(0)

  const load = useCallback(async () => {
    const requestSeq = requestSeqRef.current + 1
    requestSeqRef.current = requestSeq
    if (!script?.id) {
      setStatus(null)
      setError(null)
      setIsLoading(false)
      return null
    }
    setIsLoading(true)
    setError(null)
    const scriptId = script.id
    try {
      const current = await api.getScriptCompileStatus(scriptId)
      if (requestSeqRef.current !== requestSeq) return null
      setStatus(current)
      if (
        autoQueue &&
        (current.status === 'not_started' || isStaleBacktestCompatFailure(current)) &&
        !autoQueuedRef.current.has(scriptId)
      ) {
        autoQueuedRef.current.add(scriptId)
        const queued = await api.queueScriptCompile(scriptId)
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
  }, [autoQueue, script?.id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!script?.id || !isActiveStatus(status?.status)) return
    const timer = window.setInterval(() => {
      void load()
    }, 1500)
    return () => window.clearInterval(timer)
  }, [load, status?.status, script?.id])

  useEffect(() => {
    if (!liveStatus || !script?.id || liveStatus.script_id !== script.id) return
    setStatus((prev) => ({
      ...(prev ?? {
        job_id: liveStatus.job_id,
        script_id: liveStatus.script_id,
        script_name: liveStatus.script_name,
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
  }, [liveStatus, script?.id])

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
