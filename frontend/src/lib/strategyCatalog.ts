import { api, type StrategyResponse } from './api'

export type StrategyListItem = {
  id: string
  name: string
  code: string
  createdAt: number
  updatedAt: number
}

let strategiesCache: StrategyResponse[] | null = null
let strategiesFetchedAt = 0
let strategiesInFlight: Promise<StrategyResponse[]> | null = null

const cloneStrategies = (strategies: StrategyResponse[]) =>
  strategies.map((strategy) => ({ ...strategy }))

export const toStrategyListItems = (strategies: StrategyResponse[]): StrategyListItem[] =>
  strategies.map((strategy) => ({
    id: strategy.id,
    name: strategy.name,
    code: strategy.code,
    createdAt: strategy.created_at,
    updatedAt: strategy.updated_at,
  }))

export const peekCachedStrategies = (): StrategyResponse[] | null =>
  strategiesCache ? cloneStrategies(strategiesCache) : null

export const loadStrategies = async (
  options: { maxAgeMs?: number; force?: boolean } = {}
): Promise<StrategyResponse[]> => {
  const { maxAgeMs = 0, force = false } = options
  const now = Date.now()
  if (
    !force &&
    strategiesCache &&
    strategiesFetchedAt > 0 &&
    now - strategiesFetchedAt <= maxAgeMs
  ) {
    return cloneStrategies(strategiesCache)
  }

  if (!force && strategiesInFlight) {
    return strategiesInFlight.then(cloneStrategies)
  }

  strategiesInFlight = api
    .listStrategies()
    .then((strategies) => {
      strategiesCache = cloneStrategies(strategies)
      strategiesFetchedAt = Date.now()
      return cloneStrategies(strategiesCache)
    })
    .finally(() => {
      strategiesInFlight = null
    })

  return strategiesInFlight.then(cloneStrategies)
}

export const upsertCachedStrategy = (strategy: StrategyResponse): StrategyResponse[] => {
  const next = cloneStrategies(strategiesCache ?? [])
  const index = next.findIndex((item) => item.id === strategy.id)
  const cloned = { ...strategy }
  if (index >= 0) {
    next[index] = cloned
  } else {
    next.unshift(cloned)
  }
  strategiesCache = next
  strategiesFetchedAt = Date.now()
  return cloneStrategies(next)
}
