import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import {
  api,
  type StrategyCompileStatus,
  type TradingViewImportedStrategy,
} from '../../../lib/api'
import { mergeCompileStatusIntoImport } from './utils'

type BatchRecheckScope = 'incorrect' | 'pending' | 'all'

type UseImportsCompileQueueActionsOptions = {
  setImports: Dispatch<SetStateAction<TradingViewImportedStrategy[]>>
  setWorkspaceError: (message: string | null) => void
}

export function useImportsCompileQueueActions({
  setImports,
  setWorkspaceError,
}: UseImportsCompileQueueActionsOptions) {
  const [queueingIds, setQueueingIds] = useState<Record<string, boolean>>({})
  const [batchQueueingScope, setBatchQueueingScope] = useState<BatchRecheckScope | null>(null)

  const applyQueuedStatuses = useCallback(
    (statuses: StrategyCompileStatus[]) => {
      if (statuses.length === 0) return
      const byId = new Map(statuses.map((status) => [status.strategy_id, status]))
      setImports((current) =>
        current.map((item) => {
          const status = byId.get(item.strategy_id)
          return status ? mergeCompileStatusIntoImport(item, status) : item
        }),
      )
    },
    [setImports],
  )

  const handleRecheck = useCallback(
    async (strategyId: string) => {
      setQueueingIds((current) => ({ ...current, [strategyId]: true }))
      setWorkspaceError(null)
      try {
        const status = await api.queueStrategyCompile(strategyId)
        applyQueuedStatuses([status])
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to queue script recheck.',
        )
      } finally {
        setQueueingIds((current) => {
          const next = { ...current }
          delete next[strategyId]
          return next
        })
      }
    },
    [applyQueuedStatuses, setWorkspaceError],
  )

  const handleBatchRecheck = useCallback(
    async (scope: BatchRecheckScope) => {
      setBatchQueueingScope(scope)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewRecheckImports({ scope, limit: 500 })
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
