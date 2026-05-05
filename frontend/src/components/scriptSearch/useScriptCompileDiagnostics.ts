import { useEffect, useState } from 'react'
import { api, type ScriptCompileStatus } from '../../lib/api'
import { useAppEventsStore } from '../../store/appEventsStore'
import type { ScriptOption } from './scriptSearchModel'

type UseScriptCompileDiagnosticsParams = {
  open: boolean
  diagnosticScripts: ScriptOption[]
  visibleScripts: ScriptOption[]
}

export default function useScriptCompileDiagnostics({
  open,
  diagnosticScripts,
  visibleScripts,
}: UseScriptCompileDiagnosticsParams) {
  const liveScriptCompiles = useAppEventsStore((state) => state.scriptCompiles)
  const [compileStatusById, setCompileStatusById] = useState<Record<string, ScriptCompileStatus | null>>({})
  const [compileStatusLoading, setCompileStatusLoading] = useState(false)
  const [compileStatusError, setCompileStatusError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || diagnosticScripts.length === 0) {
      setCompileStatusLoading(false)
      return
    }
    const missingScripts = diagnosticScripts.filter(
      (script) => compileStatusById[script.id] === undefined,
    )
    if (missingScripts.length === 0) return
    let cancelled = false
    setCompileStatusLoading(true)
    setCompileStatusError(null)

    void Promise.allSettled(
      missingScripts.map(async (script) => ({
        scriptId: script.id,
        status: await api.getScriptCompileStatus(script.id),
      })),
    )
      .then((results) => {
        if (cancelled) return
        const nextStatuses: Record<string, ScriptCompileStatus | null> = {}
        let successCount = 0
        for (const result of results) {
          if (result.status !== 'fulfilled') continue
          nextStatuses[result.value.scriptId] = result.value.status
          successCount += 1
        }
        if (successCount === 0 && missingScripts.length > 0) {
          setCompileStatusError('Failed to load saved compile diagnostics.')
        }
        setCompileStatusById((prev) => ({ ...prev, ...nextStatuses }))
      })
      .finally(() => {
        if (!cancelled) {
          setCompileStatusLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [compileStatusById, diagnosticScripts, open])

  useEffect(() => {
    if (!open) return
    setCompileStatusById((prev) => {
      const next = { ...prev }
      let changed = false
      for (const script of visibleScripts) {
        const liveStatus = liveScriptCompiles[script.id]
        if (!liveStatus) continue
        next[script.id] = {
          ...(next[script.id] ?? {
            job_id: liveStatus.job_id,
            script_id: liveStatus.script_id,
            script_name: liveStatus.script_name,
            version: liveStatus.version,
            status: liveStatus.status,
            stage: liveStatus.stage,
            progress: liveStatus.progress,
            cuda_ready: liveStatus.cuda_ready,
            cuda_fast_ready: liveStatus.cuda_fast_ready,
            artifacts: [],
            created_at: liveStatus.created_at,
            updated_at: liveStatus.updated_at,
          }),
          ...liveStatus,
          artifacts: liveStatus.artifacts ?? next[script.id]?.artifacts ?? [],
        }
        changed = true
      }
      return changed ? next : prev
    })
  }, [liveScriptCompiles, open, visibleScripts])

  return {
    compileStatusById,
    compileStatusError,
    compileStatusLoading,
  }
}
