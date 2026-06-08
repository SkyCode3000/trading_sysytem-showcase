import type { AppState } from './appStore.state'
import { buildMarketContextResetPatch } from './appStore.strategySettingsState'

export type InputValuesUpdate =
  | Record<string, unknown>
  | ((prev: Record<string, unknown>) => Record<string, unknown>)

export const normalizeSymbolInput = (symbol: string) => symbol.trim()

export const buildSymbolPatch = (
  state: AppState,
  nextSymbol: string,
): Pick<AppState, 'symbol'> | Partial<AppState> => {
  if (state.symbol === nextSymbol) {
    return { symbol: nextSymbol }
  }
  return {
    symbol: nextSymbol,
    strategyXRay: null,
    ...buildMarketContextResetPatch(),
  }
}

export const buildTimeframePatch = (
  state: AppState,
  nextTimeframe: string,
): Pick<AppState, 'timeframe'> | Partial<AppState> => {
  if (state.timeframe === nextTimeframe) {
    return { timeframe: nextTimeframe }
  }
  return {
    timeframe: nextTimeframe,
    strategyXRay: null,
    ...buildMarketContextResetPatch(),
  }
}

export const buildInputValuePatch = (
  state: AppState,
  id: string,
  value: unknown,
): Pick<AppState, 'inputValues'> => ({
  inputValues: { ...state.inputValues, [id]: value },
})

export const resolveInputValuesUpdate = (
  previous: Record<string, unknown>,
  values: InputValuesUpdate,
) => (typeof values === 'function' ? values(previous) : values)

export const buildInputValuesPatch = (
  state: AppState,
  values: InputValuesUpdate,
): Pick<AppState, 'inputValues'> => ({
  inputValues: resolveInputValuesUpdate(state.inputValues, values),
})
