import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadScriptsByIds } from '../../lib/scriptCatalog'
import { readUserSettings, updateUserSettings } from '../../lib/userSettings'
import type { ScriptOption } from './gridOptimizerSelectionModel'

export default function useGridOptimizerScriptSelection({
  initialScriptId,
  scripts,
}: {
  initialScriptId?: string | null
  scripts: ScriptOption[]
}) {
  const initialScriptIdRef = useRef<string | null>(
    initialScriptId ??
      readUserSettings().scanWorkspace?.lastOpenedScriptId ??
      readUserSettings().lastOpenedScriptId ??
      null,
  )
  const [selectedScriptId, setSelectedScriptIdState] = useState<string | null>(
    () => initialScriptIdRef.current,
  )
  const [selectedScriptOption, setSelectedScriptOption] = useState<ScriptOption | null>(null)

  const selectedScript = useMemo(
    () =>
      scripts.find((item) => item.id === selectedScriptId) ??
      (selectedScriptOption?.id === selectedScriptId ? selectedScriptOption : null),
    [selectedScriptId, selectedScriptOption, scripts],
  )

  const setSelectedScriptId = useCallback((scriptId: string, script?: ScriptOption) => {
    setSelectedScriptIdState(scriptId)
    if (script) {
      setSelectedScriptOption(script)
    }
    updateUserSettings({
      scanWorkspace: {
        lastOpenedScriptId: scriptId,
      },
    })
  }, [])

  useEffect(() => {
    if (!initialScriptId || initialScriptId === selectedScriptId) return
    const script = scripts.find((item) => item.id === initialScriptId)
    setSelectedScriptId(initialScriptId, script)
  }, [initialScriptId, scripts, selectedScriptId, setSelectedScriptId])

  useEffect(() => {
    if (selectedScriptId) return
    if (scripts.length > 0) setSelectedScriptId(scripts[0].id, scripts[0])
  }, [selectedScriptId, setSelectedScriptId, scripts])

  useEffect(() => {
    if (!selectedScriptId || selectedScript) return
    let cancelled = false
    void loadScriptsByIds([selectedScriptId])
      .then((items) => {
        if (cancelled) return
        const restored = items[0]
        if (restored) {
          setSelectedScriptOption({ id: restored.id, name: restored.name })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedScript, selectedScriptId])

  return {
    selectedScript,
    selectedScriptId,
    setSelectedScriptId,
  }
}
