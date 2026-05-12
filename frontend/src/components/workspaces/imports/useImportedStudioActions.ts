import { useCallback, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../../lib/scriptCatalog'
import { useAppStore } from '../../../store/appStore'

export function useImportedStudioActions(options: {
  onOpenStudio?: (scriptId?: string | null) => void
  setWorkspaceError: (value: string | null) => void
}) {
  const { onOpenStudio, setWorkspaceError } = options
  const { scripts, setScripts, setCurrentScript, setCode } = useAppStore(
    (state) => ({
      scripts: state.scripts,
      setScripts: state.setScripts,
      setCurrentScript: state.setCurrentScript,
      setCode: state.setCode,
    }),
    shallow,
  )
  const [openingId, setOpeningId] = useState<string | null>(null)

  const openScriptInStudio = useCallback(
    async (scriptId: string) => {
      setOpeningId(scriptId)
      setWorkspaceError(null)
      try {
        const cached = scripts.find((script) => script.id === scriptId)
        if (cached?.code) {
          setCurrentScript(cached)
          setCode(cached.code)
          onOpenStudio?.(scriptId)
          return
        }

        const script = await loadScript(scriptId)
        setScripts(toScriptListItems(upsertCachedScript(script)))
        setCurrentScript(toScriptListItem(script))
        setCode(script.code)
        onOpenStudio?.(script.id)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to open imported script.',
        )
      } finally {
        setOpeningId((current) => (current === scriptId ? null : current))
      }
    },
    [onOpenStudio, scripts, setCode, setCurrentScript, setScripts, setWorkspaceError],
  )

  return {
    openingId,
    openScriptInStudio,
  }
}
