import { useCallback, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyResponse } from '../../../lib/api'
import { toStrategyListItems, upsertCachedStrategy } from '../../../lib/strategyCatalog'
import { useAppStore } from '../../../store/appStore'

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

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
        if (cached) {
          setCurrentStrategy(cached)
          setCode(cached.code)
          onOpenStudio?.()
          return
        }

        const strategy = await api.getStrategy(strategyId)
        setStrategies(toStrategyListItems(upsertCachedStrategy(strategy)))
        setCurrentStrategy(toSavedStrategy(strategy))
        setCode(strategy.code)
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
