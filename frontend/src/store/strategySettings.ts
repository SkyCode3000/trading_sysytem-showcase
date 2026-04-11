import type { InputSchema } from '../lib/api'

const STRATEGY_SETTINGS_STORAGE_KEY = 'pine_terminal_strategy_settings_v1'

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export interface StrategyProperties {
  initialCapital: number
  baseCurrency: string
  orderSize: number
  orderSizeType: string
  pyramiding: number
  commission: number
  commissionType: string
  verifyPriceTicks: number
  slippage: number
  marginLong: number
  marginShort: number
  recalcAfterFill: boolean
  recalcOnTick: boolean
  fillBarMagnifier: boolean
  fillOnBarClose: boolean
  fillStandardOhlc: boolean
}

export interface StyleSettings {
  showLines: boolean
  showTrades: boolean
  showSignalLabels: boolean
  showBoxes: boolean
  showTables: boolean
  showQuantity: boolean
  precision: string
  labelsOnPriceScale: boolean
  valuesInStatusLine: boolean
  inputsInStatusLine: boolean
}

export interface TimeframeRange {
  enabled: boolean
  min: number
  max: number
}

export interface VisibilitySettings {
  ticks: boolean
  seconds: TimeframeRange
  minutes: TimeframeRange
  hours: TimeframeRange
  days: TimeframeRange
  weeks: TimeframeRange
  months: TimeframeRange
  ranges: boolean
}

export interface PlotStyle {
  visible: boolean
  color: string
  style: string
  opacity: number
  thickness: number
  lineStyle: 'solid' | 'dashed' | 'dotted'
  seriesType:
    | 'line'
    | 'line_breaks'
    | 'step_line'
    | 'step_line_breaks'
    | 'step_line_diamonds'
    | 'histogram'
    | 'cross'
    | 'area'
    | 'area_breaks'
    | 'columns'
    | 'circles'
  priceLine: boolean
}

export interface StrategySettingsSnapshot {
  inputValues: Record<string, unknown>
  strategyProperties: StrategyProperties
  styleSettings: StyleSettings
  visibilitySettings: VisibilitySettings
  plotStyles: Record<string, PlotStyle>
}

type StrategySettingsStorage = Record<string, StrategySettingsSnapshot>

export const DEFAULT_STRATEGY_PROPERTIES: StrategyProperties = {
  initialCapital: 1000000,
  baseCurrency: 'Default',
  orderSize: 1,
  orderSizeType: 'contracts',
  pyramiding: 0,
  commission: 0.05,
  commissionType: '%',
  verifyPriceTicks: 0,
  slippage: 0,
  marginLong: 0,
  marginShort: 0,
  recalcAfterFill: false,
  recalcOnTick: false,
  fillBarMagnifier: false,
  fillOnBarClose: false,
  fillStandardOhlc: false,
}

export const DEFAULT_STYLE_SETTINGS: StyleSettings = {
  showLines: true,
  showTrades: true,
  showSignalLabels: true,
  showBoxes: true,
  showTables: true,
  showQuantity: true,
  precision: 'Default',
  labelsOnPriceScale: true,
  valuesInStatusLine: true,
  inputsInStatusLine: true,
}

export const DEFAULT_VISIBILITY_SETTINGS: VisibilitySettings = {
  ticks: true,
  seconds: { enabled: true, min: 1, max: 59 },
  minutes: { enabled: true, min: 1, max: 59 },
  hours: { enabled: true, min: 1, max: 24 },
  days: { enabled: true, min: 1, max: 366 },
  weeks: { enabled: true, min: 1, max: 52 },
  months: { enabled: true, min: 1, max: 12 },
  ranges: true,
}

export const DEFAULT_PLOT_STYLE: PlotStyle = {
  visible: true,
  color: '#3B82F6',
  style: 'solid',
  opacity: 100,
  thickness: 2,
  lineStyle: 'solid',
  seriesType: 'line',
  priceLine: false,
}

export const cloneVisibilitySettings = (
  settings: VisibilitySettings
): VisibilitySettings => ({
  ticks: settings.ticks,
  seconds: { ...settings.seconds },
  minutes: { ...settings.minutes },
  hours: { ...settings.hours },
  days: { ...settings.days },
  weeks: { ...settings.weeks },
  months: { ...settings.months },
  ranges: settings.ranges,
})

export const clonePlotStyles = (plotStyles: Record<string, PlotStyle>) =>
  Object.fromEntries(
    Object.entries(plotStyles).map(([id, style]) => [id, { ...style }])
  )

export const cloneStrategySettingsSnapshot = (
  snapshot: StrategySettingsSnapshot
): StrategySettingsSnapshot => ({
  inputValues: { ...snapshot.inputValues },
  strategyProperties: { ...snapshot.strategyProperties },
  styleSettings: { ...snapshot.styleSettings },
  visibilitySettings: cloneVisibilitySettings(snapshot.visibilitySettings),
  plotStyles: clonePlotStyles(snapshot.plotStyles),
})

const readStrategySettingsStorage = (): StrategySettingsStorage => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STRATEGY_SETTINGS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!isPlainObject(parsed)) return {}
    return Object.entries(parsed).reduce<StrategySettingsStorage>((acc, [strategyId, value]) => {
      if (!isPlainObject(value)) return acc
      const snapshot = value as Record<string, unknown>
      acc[strategyId] = {
        inputValues: isPlainObject(snapshot.inputValues) ? { ...snapshot.inputValues } : {},
        strategyProperties: {
          ...DEFAULT_STRATEGY_PROPERTIES,
          ...(isPlainObject(snapshot.strategyProperties) ? snapshot.strategyProperties : {}),
        },
        styleSettings: {
          ...DEFAULT_STYLE_SETTINGS,
          ...(isPlainObject(snapshot.styleSettings) ? snapshot.styleSettings : {}),
        },
        visibilitySettings: cloneVisibilitySettings({
          ...DEFAULT_VISIBILITY_SETTINGS,
          ...(isPlainObject(snapshot.visibilitySettings) ? snapshot.visibilitySettings : {}),
        } as VisibilitySettings),
        plotStyles: isPlainObject(snapshot.plotStyles)
          ? Object.fromEntries(
              Object.entries(snapshot.plotStyles).map(([plotId, plotStyle]) => [
                plotId,
                {
                  ...DEFAULT_PLOT_STYLE,
                  ...(isPlainObject(plotStyle) ? plotStyle : {}),
                },
              ])
            )
          : {},
      }
      return acc
    }, {})
  } catch {
    return {}
  }
}

const writeStrategySettingsStorage = (storage: StrategySettingsStorage) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STRATEGY_SETTINGS_STORAGE_KEY, JSON.stringify(storage))
  } catch {
    // Ignore storage failures.
  }
}

export const readPersistedStrategySettings = (strategyId: string | null) => {
  if (!strategyId) return null
  const storage = readStrategySettingsStorage()
  return storage[strategyId] ? cloneStrategySettingsSnapshot(storage[strategyId]) : null
}

export const buildStrategySettingsSnapshot = (state: {
  inputsSchema: InputSchema[]
  inputValues: Record<string, unknown>
  strategyProperties: StrategyProperties | null
  styleSettings: StyleSettings | null
  visibilitySettings: VisibilitySettings | null
  plotStyles: Record<string, PlotStyle> | null
}): StrategySettingsSnapshot => {
  const defaults = Object.fromEntries(
    (state.inputsSchema || []).map((input) => [input.id, input.default])
  )
  return {
    inputValues: { ...defaults, ...state.inputValues },
    strategyProperties: {
      ...(state.strategyProperties || { ...DEFAULT_STRATEGY_PROPERTIES }),
    },
    styleSettings: {
      ...(state.styleSettings || { ...DEFAULT_STYLE_SETTINGS }),
    },
    visibilitySettings: cloneVisibilitySettings(
      state.visibilitySettings || DEFAULT_VISIBILITY_SETTINGS
    ),
    plotStyles: clonePlotStyles(state.plotStyles || {}),
  }
}

export const persistStrategySettings = (
  strategyId: string | null,
  snapshot: StrategySettingsSnapshot
) => {
  if (!strategyId) return
  const storage = readStrategySettingsStorage()
  storage[strategyId] = cloneStrategySettingsSnapshot(snapshot)
  writeStrategySettingsStorage(storage)
}

export const resolveStrategyInputValues = (
  schema: InputSchema[],
  currentValues: Record<string, unknown>,
  persistedValues?: Record<string, unknown> | null
) => {
  const defaults = Object.fromEntries(schema.map((input) => [input.id, input.default]))
  if (!Object.keys(defaults).length) {
    return persistedValues ? { ...persistedValues } : { ...currentValues }
  }
  const base = persistedValues && Object.keys(persistedValues).length > 0 ? persistedValues : currentValues
  return Object.entries(defaults).reduce<Record<string, unknown>>((acc, [id, defaultValue]) => {
    acc[id] = Object.prototype.hasOwnProperty.call(base, id) ? base[id] : defaultValue
    return acc
  }, {})
}
