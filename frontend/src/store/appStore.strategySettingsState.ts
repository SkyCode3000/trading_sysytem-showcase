import type { InputSchema } from '../lib/api'
import type { SavedScript } from './appStore.types'
import type { AppState } from './appStore.state'
import {
  DEFAULT_PLOT_STYLE,
  DEFAULT_STRATEGY_PROPERTIES,
  DEFAULT_STYLE_SETTINGS,
  DEFAULT_VISIBILITY_SETTINGS,
  buildStrategySettingsSnapshot,
  clonePlotStyles,
  cloneVisibilitySettings,
  persistStrategySettings,
  readPersistedStrategySettings,
  resolveStrategyInputValues,
} from './strategySettings'

type MarketContextResetPatch = Pick<
  AppState,
  'bars' | 'barsSymbol' | 'barsTimeframe' | 'marketSyminfo' | 'result' | 'chartViewRange'
>

type StrategySettingsPatch = Partial<
  Pick<AppState, 'inputValues' | 'strategyProperties' | 'styleSettings' | 'visibilitySettings' | 'plotStyles'>
>

export const buildMarketContextResetPatch = (): MarketContextResetPatch => ({
  bars: [],
  barsSymbol: null,
  barsTimeframe: null,
  marketSyminfo: null,
  result: null,
  chartViewRange: null,
})

export const persistStrategySettingsPatch = (
  state: AppState,
  patch: StrategySettingsPatch,
) => {
  persistStrategySettings(
    state.currentStrategy?.id ?? null,
    buildStrategySettingsSnapshot({ ...state, ...patch }),
  )
}

export const resolveInputsSchemaPatch = (
  state: AppState,
  inputsSchema: InputSchema[],
): Pick<AppState, 'inputsSchema' | 'inputValues' | 'strategyProperties' | 'styleSettings' | 'visibilitySettings' | 'plotStyles'> => {
  const persisted = readPersistedStrategySettings(state.currentStrategy?.id ?? null)
  const inputValues = resolveStrategyInputValues(
    inputsSchema,
    state.inputValues,
    persisted?.inputValues,
  )
  return {
    inputsSchema,
    inputValues,
    strategyProperties: persisted?.strategyProperties
      ? { ...persisted.strategyProperties }
      : state.strategyProperties,
    styleSettings: persisted?.styleSettings
      ? { ...persisted.styleSettings }
      : state.styleSettings,
    visibilitySettings: persisted?.visibilitySettings
      ? cloneVisibilitySettings(persisted.visibilitySettings)
      : state.visibilitySettings,
    plotStyles: persisted?.plotStyles
      ? clonePlotStyles(persisted.plotStyles)
      : state.plotStyles,
  }
}

export const resolveCurrentStrategyPatch = (
  currentStrategy: SavedScript | null,
): Pick<
  AppState,
  | 'currentStrategy'
  | 'lastOpenedStrategyId'
  | 'inputValues'
  | 'strategyProperties'
  | 'styleSettings'
  | 'visibilitySettings'
  | 'plotStyles'
> => {
  const persisted = readPersistedStrategySettings(currentStrategy?.id ?? null)
  return {
    currentStrategy,
    lastOpenedStrategyId: currentStrategy?.id ?? null,
    inputValues: persisted?.inputValues ? { ...persisted.inputValues } : {},
    strategyProperties: persisted?.strategyProperties ? { ...persisted.strategyProperties } : null,
    styleSettings: persisted?.styleSettings ? { ...persisted.styleSettings } : null,
    visibilitySettings: persisted?.visibilitySettings
      ? cloneVisibilitySettings(persisted.visibilitySettings)
      : null,
    plotStyles: persisted?.plotStyles ? clonePlotStyles(persisted.plotStyles) : null,
  }
}

export const restoreStrategySettingsPatch = (state: AppState): StrategySettingsPatch => {
  if (!state.settingsSnapshot) return {}
  return {
    inputValues: { ...state.settingsSnapshot.inputValues },
    strategyProperties: { ...state.settingsSnapshot.strategyProperties },
    styleSettings: { ...state.settingsSnapshot.styleSettings },
    visibilitySettings: cloneVisibilitySettings(state.settingsSnapshot.visibilitySettings),
    plotStyles: clonePlotStyles(state.settingsSnapshot.plotStyles),
  }
}

export const buildStrategySettingsResetPatch = (state: AppState): StrategySettingsPatch => {
  const inputValues = Object.fromEntries(
    (state.inputsSchema || []).map((input) => [input.id, input.default]),
  )
  const patch: StrategySettingsPatch = {
    inputValues,
    strategyProperties: { ...DEFAULT_STRATEGY_PROPERTIES },
    styleSettings: { ...DEFAULT_STYLE_SETTINGS },
    visibilitySettings: cloneVisibilitySettings(DEFAULT_VISIBILITY_SETTINGS),
    plotStyles: {},
  }
  persistStrategySettingsPatch(state, patch)
  return patch
}

export const mergeStrategyPropertyPatch = <K extends keyof typeof DEFAULT_STRATEGY_PROPERTIES>(
  state: AppState,
  key: K,
  value: (typeof DEFAULT_STRATEGY_PROPERTIES)[K],
) => ({
  ...(state.strategyProperties || { ...DEFAULT_STRATEGY_PROPERTIES }),
  [key]: value,
})

export const mergeStyleSettingPatch = <K extends keyof typeof DEFAULT_STYLE_SETTINGS>(
  state: AppState,
  key: K,
  value: (typeof DEFAULT_STYLE_SETTINGS)[K],
) => ({
  ...(state.styleSettings || { ...DEFAULT_STYLE_SETTINGS }),
  [key]: value,
})

export const mergeVisibilitySettingPatch = <K extends keyof typeof DEFAULT_VISIBILITY_SETTINGS>(
  state: AppState,
  key: K,
  value: (typeof DEFAULT_VISIBILITY_SETTINGS)[K],
) => ({
  ...(state.visibilitySettings
    ? cloneVisibilitySettings(state.visibilitySettings)
    : cloneVisibilitySettings(DEFAULT_VISIBILITY_SETTINGS)),
  [key]: value,
})

export const mergePlotStylePatch = (
  state: AppState,
  plotId: string,
  style: Partial<typeof DEFAULT_PLOT_STYLE>,
) => ({
  ...(state.plotStyles || {}),
  [plotId]: {
    ...(state.plotStyles?.[plotId] || { ...DEFAULT_PLOT_STYLE }),
    ...style,
  },
})
