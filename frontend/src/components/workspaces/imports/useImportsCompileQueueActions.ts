import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import {
  api,
  type ScriptCompileStatus,
  type TradingViewImportedScript,
} from '../../../lib/api'
import { mergeCompileStatusIntoImport } from './utils'
import type { ScriptKindFilter } from './types'

type BatchRecheckScope = 'incorrect' | 'pending' | 'all'

type UseImportsCompileQueueActionsOptions = {
  setImports: Dispatch<SetStateAction<TradingViewImportedScript[]>>
  setWorkspaceError: (message: string | null) => void
}

export function useImportsCompileQueueActions({
  setImports,
  setWorkspaceError,
}: UseImportsCompileQueueActionsOptions) {
  const [queueingIds, setQueueingIds] = useState<Record<string, boolean>>({})
  const [batchQueueingScope, setBatchQueueingScope] = useState<BatchRecheckScope | null>(null)

  const applyQueuedStatuses = useCallback(
    (statuses: ScriptCompileStatus[]) => {
      if (statuses.length === 0) return
      const byId = new Map(statuses.map((status) => [status.script_id, status]))
      setImports((current) =>
        current.map((item) => {
          const status = byId.get(item.script_id)
          return status ? mergeCompileStatusIntoImport(item, status) : item
        }),
      )
    },
    [setImports],
  )

  const handleRecheck = useCallback(
    async (scriptId: string) => {
      setQueueingIds((current) => ({ ...current, [scriptId]: true }))
      setWorkspaceError(null)
      try {
        const status = await api.queueScriptCompile(scriptId)
        applyQueuedStatuses([status])
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue script recheck.',
        )
      } finally {
        setQueueingIds((current) => {
          const next = { ...current }
          delete next[scriptId]
          return next
        })
      }
    },
    [applyQueuedStatuses, setWorkspaceError],
  )

  const handleBatchRecheck = useCallback(
    async (scope: BatchRecheckScope, scriptType: ScriptKindFilter = 'all') => {
      setBatchQueueingScope(scope)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewRecheckImports({
          scope,
          script_type: scriptType,
          limit: 500,
          concurrency: 32,
        })
        applyQueuedStatuses(response.items)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue import status refresh.',
        )
      } finally {
        setBatchQueueingScope((current) => (current === scope ? null : current))
      }
    },
    [applyQueuedStatuses, setWorkspaceError],
  )

  return {
    queueingIds,
    batchQueueingScope,
    handleRecheck,
    handleBatchRecheck,
  }
}
