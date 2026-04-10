import { useCallback, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../../lib/strategyCatalog'
import { useAppStore } from '../../../store/appStore'

export function useImportedStudioActions(options: {
  onOpenStudio?: () => void
  setWorkspaceError: (value: string | null) => void
}) {
  const { onOpenStudio, setWorkspaceError } = options
  const { strategies, setStrategies, setCurrentStrategy, setCode } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
    }),
    shallow,
  )
  const [openingId, setOpeningId] = useState<string | null>(null)

  const openStrategyInStudio = useCallback(
    async (strategyId: string) => {
      setOpeningId(strategyId)
      setWorkspaceError(null)
      try {
        const cached = strategies.find((strategy) => strategy.id === strategyId)
        if (cached?.code) {
          setCurrentStrategy(cached)
          setCode(cached.code)
          onOpenStudio?.()
          return
        }

        const script = await loadScript(strategyId)
        setStrategies(toScriptListItems(upsertCachedScript(script)))
        setCurrentStrategy(toScriptListItem(script))
        setCode(script.code)
        onOpenStudio?.()
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to open imported script.',
        )
      } finally {
        setOpeningId((current) => (current === strategyId ? null : current))
      }
    },
    [onOpenStudio, setCode, setCurrentStrategy, setStrategies, setWorkspaceError, strategies],
  )

  return {
    openingId,
    openStrategyInStudio,
  }
}
