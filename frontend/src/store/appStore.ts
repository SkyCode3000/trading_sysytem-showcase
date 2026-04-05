import { create } from 'zustand'
import type {
  CompileLogEntry,
  Diagnostic,
  HlineDef,
  FillDef,
  PlotDef,
  CandlePlot,
  BarPlot,
  LineObject,
  LabelObject,
  BoxObject,
  TableObject,
  PolylineObject,
  LineFillObject,
  RealtimeSnapshot,
  RealtimeDelta,
  IndexedValue,
  CandleDelta,
  BarDelta,
  ObjectDelta,
  InputSchema,
  ScriptMetadata,
  Syminfo,
  MetricsResponse,
  PerformanceSummary,
} from '../lib/api'
import { mergeSyminfo } from '../lib/syminfo'
import { normalizeTimeframe } from '../lib/timeframe'

const SETTINGS_STORAGE_KEY = 'pine_terminal_user_settings_v1'
const LAST_OPENED_STRATEGY_STORAGE_KEY = 'pine_terminal_last_opened_strategy_v1'
const STRATEGY_SETTINGS_STORAGE_KEY = 'pine_terminal_strategy_settings_v1'

type UserSettings = {
  symbol?: string
  timeframe?: string
  autoRecalculateInputs?: boolean
}

const readUserSettings = (): UserSettings => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    return {
      symbol: typeof parsed.symbol === 'string' ? parsed.symbol : undefined,
      timeframe: typeof parsed.timeframe === 'string' ? parsed.timeframe : undefined,
      autoRecalculateInputs:
        typeof parsed.autoRecalculateInputs === 'boolean'
          ? parsed.autoRecalculateInputs
          : undefined,
    }
  } catch {
    return {}
  }
}

const writeUserSettings = (settings: UserSettings) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage failures (private mode, quota, etc.).
  }
}

const readLastOpenedStrategyId = (): string | null => {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(LAST_OPENED_STRATEGY_STORAGE_KEY)
    return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null
  } catch {
    return null
  }
}

const writeLastOpenedStrategyId = (strategyId: string | null) => {
  if (typeof window === 'undefined') return
  try {
    if (strategyId) {
      window.localStorage.setItem(LAST_OPENED_STRATEGY_STORAGE_KEY, strategyId)
    } else {
      window.localStorage.removeItem(LAST_OPENED_STRATEGY_STORAGE_KEY)
    }
  } catch {
    // Ignore storage failures.
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export interface BacktestResult {
  runId: string
  runHash: string
  sourceBarIndexOffset?: number
  barsContextLength?: number
  engineUsed?: string
  engineAttempted?: string
  engineFallbackReason?: string
  syminfo?: Syminfo | null
  performance?: PerformanceSummary
  metrics: {
    netProfit: number
    netProfitPercent: number
    grossProfit: number
    grossLoss: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number
    profitFactor: number
    maxDrawdown: number
    maxDrawdownPercent: number
  } | null
  trades: Trade[]
  equityCurve: number[]
  plots: Record<string, (number | null)[]>
  plotColors: Record<string, (number | null)[]>
  plotDefinitions: PlotDef[]
  hlines: HlineDef[]
  fills: FillDef[]
  bgcolors: (number | null)[]
  barcolors: (number | null)[]
  plotCandles: CandlePlot[]
  plotBars: BarPlot[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  tables: TableObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
  runtimeLogs: string[]
}

interface Trade {
  entryBar: number
  entryTime: number
  entryPrice: number
  exitBar: number
  exitTime: number
  exitPrice: number
  qty: number
  direction: string
  pnl: number
  id: string
}

type StrategyTradeLike = {
  entry_bar?: unknown
  entry_time?: unknown
  entry_price?: unknown
  exit_bar?: unknown
  exit_time?: unknown
  exit_price?: unknown
  qty?: unknown
  direction?: unknown
  pnl?: unknown
  entry_id?: unknown
}

const asFiniteNumber = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

const mapStrategyTrades = (strategyState: unknown): Trade[] | null => {
  if (!strategyState || typeof strategyState !== 'object') return null
  const trades = (strategyState as { trades?: unknown }).trades
  if (!Array.isArray(trades)) return null
  const mapped = trades
    .map((raw) => {
      const trade = raw as StrategyTradeLike
      const entryBar = asFiniteNumber(trade.entry_bar)
      const exitBar = asFiniteNumber(trade.exit_bar)
      const entryPrice = asFiniteNumber(trade.entry_price)
      const exitPrice = asFiniteNumber(trade.exit_price)
      if (entryBar === null || exitBar === null || entryPrice === null || exitPrice === null) {
        return null
      }
      const entryTime = asFiniteNumber(trade.entry_time)
      const exitTime = asFiniteNumber(trade.exit_time)
      const qty = asFiniteNumber(trade.qty) ?? 0
      const pnl = asFiniteNumber(trade.pnl) ?? 0
      const direction =
        typeof trade.direction === 'string' && trade.direction.length > 0
          ? trade.direction
          : String(trade.direction ?? 'Long')
      const id =
        typeof trade.entry_id === 'string' && trade.entry_id.length > 0
          ? trade.entry_id
          : `${Math.round(entryBar)}:${Math.round(exitBar)}:${direction}`
      return {
        entryBar: Math.round(entryBar),
        entryTime: entryTime ?? Number.NaN,
        entryPrice,
        exitBar: Math.round(exitBar),
        exitTime: exitTime ?? Number.NaN,
        exitPrice,
        qty,
        direction,
        pnl,
        id,
      }
    })
    .filter((trade): trade is Trade => Boolean(trade))
  return mapped
}

const mapMetrics = (metrics: MetricsResponse | null | undefined): BacktestResult['metrics'] => {
  if (!metrics) return null
  return {
    netProfit: metrics.net_profit || 0,
    netProfitPercent: metrics.net_profit_percent || 0,
    grossProfit: metrics.gross_profit || 0,
    grossLoss: metrics.gross_loss || 0,
    totalTrades: metrics.total_trades || 0,
    winningTrades: metrics.winning_trades || 0,
    losingTrades: metrics.losing_trades || 0,
    winRate: metrics.win_rate || 0,
    profitFactor: metrics.profit_factor || 0,
    maxDrawdown: metrics.max_drawdown || 0,
    maxDrawdownPercent: metrics.max_drawdown_percent || 0,
  }
}

export interface OhlcvBar {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

interface SavedStrategy {
  id: string
  name: string
  code: string
  createdAt: number
  updatedAt: number
}

export type EditorDialog = 'save' | 'load' | 'history'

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

export type ChartViewRange = {
  from: number
  to: number
  barSpacing?: number
  rightOffset?: number
  leftOffset?: number
  fromIndex?: number
  toIndex?: number
  priceRange?: { min: number; max: number }
  autoScale?: boolean
}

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

const cloneVisibilitySettings = (settings: VisibilitySettings): VisibilitySettings => ({
  ticks: settings.ticks,
  seconds: { ...settings.seconds },
  minutes: { ...settings.minutes },
  hours: { ...settings.hours },
  days: { ...settings.days },
  weeks: { ...settings.weeks },
  months: { ...settings.months },
  ranges: settings.ranges,
})

const clonePlotStyles = (plotStyles: Record<string, PlotStyle>) =>
  Object.fromEntries(
    Object.entries(plotStyles).map(([id, style]) => [id, { ...style }])
  )

const cloneStrategySettingsSnapshot = (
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

const readPersistedStrategySettings = (strategyId: string | null) => {
  if (!strategyId) return null
  const storage = readStrategySettingsStorage()
  return storage[strategyId] ? cloneStrategySettingsSnapshot(storage[strategyId]) : null
}

const buildStrategySettingsSnapshot = (state: {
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

const persistStrategySettings = (
  strategyId: string | null,
  snapshot: StrategySettingsSnapshot
) => {
  if (!strategyId) return
  const storage = readStrategySettingsStorage()
  storage[strategyId] = cloneStrategySettingsSnapshot(snapshot)
  writeStrategySettingsStorage(storage)
}

const resolveStrategyInputValues = (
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

interface AppState {
  // Code
  code: string
  setCode: (code: string) => void
  
  // Symbol/Timeframe
  symbol: string
  setSymbol: (symbol: string) => void
  timeframe: string
  setTimeframe: (timeframe: string) => void
  
  // Data
  bars: OhlcvBar[]
  setBars: (bars: OhlcvBar[]) => void
  prependBars: (bars: OhlcvBar[]) => void
  appendBars: (bars: OhlcvBar[]) => void
  updateLastBar: (bar: OhlcvBar) => void
  applyBarUpdate: (update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null }) => void
  barsSymbol: string | null
  barsTimeframe: string | null
  setBarsMeta: (symbol: string, timeframe: string) => void
  
  // Results
  result: BacktestResult | null
  setResult: (result: BacktestResult | null) => void
  applyRealtimeSnapshot: (snapshot: RealtimeSnapshot) => void
  applyRealtimeDelta: (delta: RealtimeDelta) => void
  marketSyminfo: Syminfo | null
  setMarketSyminfo: (syminfo: Syminfo | null) => void

  // Realtime session
  realtimeSessionId: string | null
  setRealtimeSessionId: (id: string | null) => void

  // Backtest engine
  backtestEngine: 'cpu' | 'gpu' | 'auto'
  setBacktestEngine: (engine: 'cpu' | 'gpu' | 'auto') => void

  // Inputs schema and values
  inputsSchema: InputSchema[]
  setInputsSchema: (schema: InputSchema[]) => void
  inputValues: Record<string, unknown>
  setInputValue: (id: string, value: unknown) => void
  setInputValues: (
    values:
      | Record<string, unknown>
      | ((prev: Record<string, unknown>) => Record<string, unknown>)
  ) => void
  autoRecalculateInputs: boolean
  setAutoRecalculateInputs: (enabled: boolean) => void
  
  // Loading state
  isLoading: boolean
  setIsLoading: (loading: boolean) => void
  runMode: 'loaded' | null
  setRunMode: (mode: 'loaded' | null) => void
  runStartedAt: number | null
  setRunStartedAt: (startedAt: number | null) => void
  runBarsCount: number | null
  setRunBarsCount: (barsCount: number | null) => void

  // Compile logs and diagnostics
  compileLog: CompileLogEntry[]
  setCompileLog: (entries: CompileLogEntry[]) => void
  compileDiagnostics: Diagnostic[]
  setCompileDiagnostics: (entries: Diagnostic[]) => void

  // Script metadata
  scriptMetadata: ScriptMetadata | null
  setScriptMetadata: (metadata: ScriptMetadata | null) => void
  
  // Error
  error: string | null
  setError: (error: string | null) => void

  // Engine notice
  engineNotice: string | null
  setEngineNotice: (notice: string | null) => void
  
  // Compiled IR
  irId: string | null
  setIrId: (id: string | null) => void
  lastCompileKey: string | null
  setLastCompileKey: (key: string | null) => void
  
  // Current strategy
  currentStrategy: SavedStrategy | null
  setCurrentStrategy: (strategy: SavedStrategy | null) => void
  lastOpenedStrategyId: string | null

  // Editor dialogs
  activeEditorDialog: EditorDialog | null
  openEditorDialog: (dialog: EditorDialog) => void
  closeEditorDialog: () => void
  
  // Strategies list
  strategies: SavedStrategy[]
  setStrategies: (strategies: SavedStrategy[]) => void

  // Chart focus
  chartViewRange: ChartViewRange | null
  setChartViewRange: (range: ChartViewRange | null) => void

  // Strategy Settings Panel
  strategyProperties: StrategyProperties | null
  setStrategyProperty: <K extends keyof StrategyProperties>(key: K, value: StrategyProperties[K]) => void
  styleSettings: StyleSettings | null
  setStyleSetting: <K extends keyof StyleSettings>(key: K, value: StyleSettings[K]) => void
  visibilitySettings: VisibilitySettings | null
  setVisibilitySetting: <K extends keyof VisibilitySettings>(key: K, value: VisibilitySettings[K]) => void
  plotStyles: Record<string, PlotStyle> | null
  setPlotStyle: (plotId: string, style: Partial<PlotStyle>) => void

  // Strategy Settings snapshots
  settingsSnapshot: StrategySettingsSnapshot | null
  snapshotStrategySettings: () => void
  restoreStrategySettings: () => void
  applyStrategySettings: () => void
  resetStrategySettings: () => void
}

const DEFAULT_CODE = `// Pine Script Strategy
//@version=5
strategy("SMA Crossover", overlay=true)

// Inputs
fast_length = input.int(10, "Fast SMA")
slow_length = input.int(20, "Slow SMA")

// Calculate SMAs
fast_sma = ta.sma(close, fast_length)
slow_sma = ta.sma(close, slow_length)

// Plot
plot(fast_sma, color=color.blue, title="Fast SMA")
plot(slow_sma, color=color.red, title="Slow SMA")

// Strategy logic
if ta.crossover(fast_sma, slow_sma)
    strategy.entry("Long", strategy.long)

if ta.crossunder(fast_sma, slow_sma)
    strategy.close("Long")
`

const savedSettings = readUserSettings()
const DEFAULT_LAST_OPENED_STRATEGY_ID = readLastOpenedStrategyId()
const DEFAULT_SYMBOL =
  typeof savedSettings.symbol === 'string' && savedSettings.symbol.trim().length > 0
    ? savedSettings.symbol.trim()
    : 'SOLUSDT'
const DEFAULT_TIMEFRAME =
  typeof savedSettings.timeframe === 'string' && savedSettings.timeframe.trim().length > 0
    ? normalizeTimeframe(savedSettings.timeframe)
    : '5m'
const DEFAULT_AUTO_RECALCULATE_INPUTS =
  typeof savedSettings.autoRecalculateInputs === 'boolean'
    ? savedSettings.autoRecalculateInputs
    : true

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const findBarIndexByTime = (bars: OhlcvBar[], time: number) => {
  if (!bars.length || !Number.isFinite(time)) return null
  let lo = 0
  let hi = bars.length - 1
  if (time <= bars[0].time) return time === bars[0].time ? 0 : null
  if (time >= bars[hi].time) return time === bars[hi].time ? hi : null
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === time) return mid
    if (midTime < time) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return null
}

const applyIndexedValues = <T>(values: (T | null)[], updates: IndexedValue<T>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    if (index < 0) return
    const nextValue = update.value ?? null
    const needsResize = next.length <= index
    const currentValue = needsResize ? null : (next[index] ?? null)
    if (!needsResize && currentValue === nextValue) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      const previousLength = next.length
      next.length = index + 1
      for (let i = previousLength; i < next.length; i += 1) {
        if (next[i] === undefined) next[i] = null
      }
    }
    next[index] = nextValue
  })
  return changed ? next : values
}

const applyIndexedNumbers = (values: number[], updates: IndexedValue<number>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    const value = update.value
    if (index < 0 || value === null || value === undefined) return
    const needsResize = next.length <= index
    if (!needsResize && next[index] === value) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      next.length = index + 1
    }
    next[index] = value
  })
  return changed ? next : values
}

const applyObjectDelta = <T extends { id: number }>(
  existing: T[],
  delta: ObjectDelta<T>
): T[] => {
  if (delta.added.length === 0 && delta.updated.length === 0 && delta.removed.length === 0) {
    return existing
  }
  const map = new Map<number, T>()
  existing.forEach((item) => map.set(item.id, item))
  let changed = false
  delta.added.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.updated.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.removed.forEach((id) => {
    if (map.delete(id)) changed = true
  })
  return changed ? Array.from(map.values()) : existing
}

const applyCandleDeltas = (plots: CandlePlot[], deltas: CandleDelta[]): CandlePlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, CandlePlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const plot = map.get(delta.id) ?? {
      id: delta.id,
      title: delta.id,
      open: [],
      high: [],
      low: [],
      close: [],
      color: [],
      wickcolor: [],
      bordercolor: [],
    }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    plot.wickcolor = applyIndexedValues(plot.wickcolor, [{ index, value: delta.wickcolor ?? null }])
    plot.bordercolor = applyIndexedValues(plot.bordercolor, [
      { index, value: delta.bordercolor ?? null },
    ])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}

const applyBarDeltas = (plots: BarPlot[], deltas: BarDelta[]): BarPlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, BarPlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const plot = map.get(delta.id) ?? {
      id: delta.id,
      title: delta.id,
      open: [],
      high: [],
      low: [],
      close: [],
      color: [],
    }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}

const applyBarsUpdate = (
  bars: OhlcvBar[],
  update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null }
): OhlcvBar[] => {
  if (!update.confirmedBar) {
    if (bars.length === 0) {
      return [update.bar]
    }
    const last = bars[bars.length - 1]
    if (last.time === update.bar.time) {
      const next = bars.slice()
      next[next.length - 1] = update.bar
      return next
    }
    if (update.bar.time > last.time) {
      return [...bars, update.bar]
    }
    const index = findBarIndexByTime(bars, update.bar.time)
    if (index === null) {
      return bars
    }
    const next = bars.slice()
    next[index] = update.bar
    return next
  }

  const next = bars.slice()
  const upsert = (bar: OhlcvBar) => {
    if (next.length === 0) {
      next.push(bar)
      return
    }
    const last = next[next.length - 1]
    if (last.time === bar.time) {
      next[next.length - 1] = bar
      return
    }
    if (bar.time > last.time) {
      next.push(bar)
      return
    }
    const index = findBarIndexByTime(next, bar.time)
    if (index !== null) {
      next[index] = bar
    }
  }

  upsert(update.confirmedBar)
  upsert(update.bar)
  return next
}

export const useAppStore = create<AppState>((set) => ({
  code: DEFAULT_CODE,
  setCode: (code) => set({ code }),
  
  symbol: DEFAULT_SYMBOL,
  setSymbol: (symbol) =>
    set((state) => {
      const nextSymbol = symbol.trim()
      writeUserSettings({
        symbol: nextSymbol,
        timeframe: state.timeframe,
        autoRecalculateInputs: state.autoRecalculateInputs,
      })
      if (state.symbol === nextSymbol) {
        return { symbol: nextSymbol }
      }
      return {
        symbol: nextSymbol,
        bars: [],
        barsSymbol: null,
        barsTimeframe: null,
        marketSyminfo: null,
        result: null,
        chartViewRange: null,
      }
    }),
  
  timeframe: DEFAULT_TIMEFRAME,
  setTimeframe: (timeframe) =>
    set((state) => {
      const nextTimeframe = normalizeTimeframe(timeframe)
      writeUserSettings({
        symbol: state.symbol,
        timeframe: nextTimeframe,
        autoRecalculateInputs: state.autoRecalculateInputs,
      })
      if (state.timeframe === nextTimeframe) {
        return { timeframe: nextTimeframe }
      }
      return {
        timeframe: nextTimeframe,
        bars: [],
        barsSymbol: null,
        barsTimeframe: null,
        marketSyminfo: null,
        result: null,
        chartViewRange: null,
      }
    }),
  
  bars: [],
  setBars: (bars) => set({ bars }),
  prependBars: (bars) =>
    set((state) => ({
      bars: mergeBars(bars, state.bars),
    })),
  appendBars: (bars) =>
    set((state) => ({
      bars: mergeBars(state.bars, bars),
    })),
  updateLastBar: (bar) =>
    set((state) => {
      const next = applyBarsUpdate(state.bars, { bar })
      return next === state.bars ? { bars: state.bars } : { bars: next }
    }),
  applyBarUpdate: (update) =>
    set((state) => {
      const next = applyBarsUpdate(state.bars, update)
      return next === state.bars ? { bars: state.bars } : { bars: next }
    }),
  barsSymbol: null,
  barsTimeframe: null,
  setBarsMeta: (symbol, timeframe) => set({ barsSymbol: symbol, barsTimeframe: timeframe }),
  
  result: null,
  setResult: (result) =>
    set(() => ({
      result,
    })),
  applyRealtimeSnapshot: (snapshot) =>
    set((state) => {
      const base = state.result ?? {
        runId: '',
        runHash: '',
        sourceBarIndexOffset: 0,
        barsContextLength: 0,
        syminfo: null,
        metrics: null,
        trades: [],
        equityCurve: [],
        plots: {},
        plotColors: {},
        plotDefinitions: [],
        hlines: [],
        fills: [],
        bgcolors: [],
        barcolors: [],
        plotCandles: [],
        plotBars: [],
        lines: [],
        labels: [],
        boxes: [],
        tables: [],
        polylines: [],
        linefills: [],
        runtimeLogs: [],
      }
      const strategyTrades = mapStrategyTrades(snapshot.strategy_state)
      const metrics =
        snapshot.metrics === undefined ? base.metrics : mapMetrics(snapshot.metrics)
      const equityCurve = Array.isArray(snapshot.equity_curve)
        ? snapshot.equity_curve
        : base.equityCurve
      const hasPlots = snapshot.plots && Object.keys(snapshot.plots).length > 0
      const hasPlotDefinitions =
        Array.isArray(snapshot.plot_definitions) && snapshot.plot_definitions.length > 0
      const hasPlotCandles =
        Array.isArray(snapshot.plot_candles) && snapshot.plot_candles.length > 0
      const hasPlotBars = Array.isArray(snapshot.plot_bars) && snapshot.plot_bars.length > 0
      const syminfo = mergeSyminfo(snapshot.syminfo ?? null, base.syminfo ?? null)
      const plots = hasPlots ? snapshot.plots : base.plots
      const plotDefinitions = hasPlotDefinitions ? snapshot.plot_definitions : base.plotDefinitions
      const hlines = snapshot.hlines ?? base.hlines
      const fills = snapshot.fills ?? base.fills
      const bgcolors = snapshot.bgcolors ?? base.bgcolors
      const barcolors = snapshot.barcolors ?? base.barcolors
      const plotCandles = hasPlotCandles ? snapshot.plot_candles : base.plotCandles
      const plotBars = hasPlotBars ? snapshot.plot_bars : base.plotBars
      const lines = snapshot.lines ?? base.lines
      const labels = snapshot.labels ?? base.labels
      const boxes = snapshot.boxes ?? base.boxes
      const tables = snapshot.tables ?? base.tables
      const polylines = snapshot.polylines ?? base.polylines
      const linefills = snapshot.linefills ?? base.linefills
      const trades = strategyTrades ?? base.trades
      const marketSyminfo = mergeSyminfo(state.marketSyminfo ?? null, snapshot.syminfo ?? null)
      const resultUnchanged =
        state.result !== null &&
        syminfo === base.syminfo &&
        metrics === base.metrics &&
        equityCurve === base.equityCurve &&
        plots === base.plots &&
        plotDefinitions === base.plotDefinitions &&
        hlines === base.hlines &&
        fills === base.fills &&
        bgcolors === base.bgcolors &&
        barcolors === base.barcolors &&
        plotCandles === base.plotCandles &&
        plotBars === base.plotBars &&
        lines === base.lines &&
        labels === base.labels &&
        boxes === base.boxes &&
        tables === base.tables &&
        polylines === base.polylines &&
        linefills === base.linefills &&
        trades === base.trades
      if (resultUnchanged && marketSyminfo === state.marketSyminfo) return state
      return {
        result: resultUnchanged
          ? state.result
          : {
              ...base,
              syminfo,
              sourceBarIndexOffset: base.sourceBarIndexOffset ?? 0,
              barsContextLength: base.barsContextLength ?? 0,
              metrics,
              equityCurve,
              plots,
              plotDefinitions,
              hlines,
              fills,
              bgcolors,
              barcolors,
              plotCandles,
              plotBars,
              lines,
              labels,
              boxes,
              tables,
              polylines,
              linefills,
              trades,
            },
        marketSyminfo,
      }
    }),
  applyRealtimeDelta: (delta) =>
    set((state) => {
      const base = state.result ?? {
        runId: '',
        runHash: '',
        sourceBarIndexOffset: 0,
        barsContextLength: 0,
        syminfo: null,
        metrics: null,
        trades: [],
        equityCurve: [],
        plots: {},
        plotColors: {},
        plotDefinitions: [],
        hlines: [],
        fills: [],
        bgcolors: [],
        barcolors: [],
        plotCandles: [],
        plotBars: [],
        lines: [],
        labels: [],
        boxes: [],
        tables: [],
        polylines: [],
        linefills: [],
        runtimeLogs: [],
      }
      let nextPlots = base.plots
      Object.entries(delta.plots || {}).forEach(([id, updates]) => {
        const currentValues = nextPlots[id] ?? []
        const updatedValues = applyIndexedValues(currentValues, updates)
        if (updatedValues !== currentValues) {
          if (nextPlots === base.plots) nextPlots = { ...base.plots }
          nextPlots[id] = updatedValues
        }
      })
      const strategyTrades = mapStrategyTrades(delta.strategy_state)
      const metrics =
        delta.metrics === undefined ? base.metrics : mapMetrics(delta.metrics)
      const equityUpdates = Array.isArray(delta.equity_curve) ? delta.equity_curve : []
      const equityCurve = applyIndexedNumbers(base.equityCurve ?? [], equityUpdates)
      const bgcolors = applyIndexedValues(base.bgcolors ?? [], delta.bgcolors || [])
      const barcolors = applyIndexedValues(base.barcolors ?? [], delta.barcolors || [])
      const plotCandles = applyCandleDeltas(base.plotCandles ?? [], delta.plot_candles || [])
      const plotBars = applyBarDeltas(base.plotBars ?? [], delta.plot_bars || [])
      const plotDefinitions = delta.plot_definitions ?? base.plotDefinitions
      const hlines = delta.hlines ?? base.hlines
      const fills = delta.fills ?? base.fills
      const lines = applyObjectDelta(base.lines ?? [], delta.lines)
      const labels = applyObjectDelta(base.labels ?? [], delta.labels)
      const boxes = applyObjectDelta(base.boxes ?? [], delta.boxes)
      const tables = applyObjectDelta(base.tables ?? [], delta.tables)
      const polylines = applyObjectDelta(base.polylines ?? [], delta.polylines)
      const linefills = applyObjectDelta(base.linefills ?? [], delta.linefills)
      const trades = strategyTrades ?? base.trades
      const resultUnchanged =
        state.result !== null &&
        metrics === base.metrics &&
        equityCurve === base.equityCurve &&
        nextPlots === base.plots &&
        bgcolors === base.bgcolors &&
        barcolors === base.barcolors &&
        plotCandles === base.plotCandles &&
        plotBars === base.plotBars &&
        plotDefinitions === base.plotDefinitions &&
        hlines === base.hlines &&
        fills === base.fills &&
        lines === base.lines &&
        labels === base.labels &&
        boxes === base.boxes &&
        tables === base.tables &&
        polylines === base.polylines &&
        linefills === base.linefills &&
        trades === base.trades
      if (resultUnchanged) return state
      return {
        result: {
          ...base,
          sourceBarIndexOffset: base.sourceBarIndexOffset ?? 0,
          barsContextLength: base.barsContextLength ?? 0,
          syminfo: base.syminfo ?? null,
          metrics,
          equityCurve,
          plots: nextPlots,
          bgcolors,
          barcolors,
          plotCandles,
          plotBars,
          plotDefinitions,
          hlines,
          fills,
          lines,
          labels,
          boxes,
          tables,
          polylines,
          linefills,
          trades,
        },
      }
    }),

  marketSyminfo: null,
  setMarketSyminfo: (marketSyminfo) =>
    set((state) => ({
      marketSyminfo: mergeSyminfo(state.marketSyminfo ?? null, marketSyminfo ?? null),
    })),

  realtimeSessionId: null,
  setRealtimeSessionId: (realtimeSessionId) => set({ realtimeSessionId }),

  backtestEngine: 'cpu',
  setBacktestEngine: (backtestEngine) => set({ backtestEngine }),

  inputsSchema: [],
  setInputsSchema: (inputsSchema) =>
    set((state) => {
      const persisted = readPersistedStrategySettings(state.currentStrategy?.id ?? null)
      const inputValues = resolveStrategyInputValues(
        inputsSchema,
        state.inputValues,
        persisted?.inputValues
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
    }),
  inputValues: {},
  setInputValue: (id, value) =>
    set((state) => {
      const inputValues = { ...state.inputValues, [id]: value }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, inputValues })
      )
      return { inputValues }
    }),
  setInputValues: (values) =>
    set((state) => {
      const nextValues =
        typeof values === 'function' ? values(state.inputValues) : values
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, inputValues: nextValues })
      )
      return { inputValues: nextValues }
    }),
  autoRecalculateInputs: DEFAULT_AUTO_RECALCULATE_INPUTS,
  setAutoRecalculateInputs: (autoRecalculateInputs) =>
    set((state) => {
      writeUserSettings({
        symbol: state.symbol,
        timeframe: state.timeframe,
        autoRecalculateInputs,
      })
      return { autoRecalculateInputs }
    }),
  
  isLoading: false,
  setIsLoading: (isLoading) => set({ isLoading }),
  runMode: null,
  setRunMode: (runMode) => set({ runMode }),
  runStartedAt: null,
  setRunStartedAt: (runStartedAt) => set({ runStartedAt }),
  runBarsCount: null,
  setRunBarsCount: (runBarsCount) => set({ runBarsCount }),

  compileLog: [],
  setCompileLog: (compileLog) => set({ compileLog }),
  compileDiagnostics: [],
  setCompileDiagnostics: (compileDiagnostics) => set({ compileDiagnostics }),

  scriptMetadata: null,
  setScriptMetadata: (scriptMetadata) => set({ scriptMetadata }),
  
  error: null,
  setError: (error) => set({ error }),

  engineNotice: null,
  setEngineNotice: (engineNotice) => set({ engineNotice }),
  
  irId: null,
  setIrId: (irId) => set({ irId }),
  lastCompileKey: null,
  setLastCompileKey: (lastCompileKey) => set({ lastCompileKey }),
  
  currentStrategy: null,
  setCurrentStrategy: (currentStrategy) => {
    const persisted = readPersistedStrategySettings(currentStrategy?.id ?? null)
    writeLastOpenedStrategyId(currentStrategy?.id ?? null)
    set({
      currentStrategy,
      lastOpenedStrategyId: currentStrategy?.id ?? null,
      inputValues: persisted?.inputValues ? { ...persisted.inputValues } : {},
      strategyProperties: persisted?.strategyProperties
        ? { ...persisted.strategyProperties }
        : null,
      styleSettings: persisted?.styleSettings ? { ...persisted.styleSettings } : null,
      visibilitySettings: persisted?.visibilitySettings
        ? cloneVisibilitySettings(persisted.visibilitySettings)
        : null,
      plotStyles: persisted?.plotStyles ? clonePlotStyles(persisted.plotStyles) : null,
    })
  },
  lastOpenedStrategyId: DEFAULT_LAST_OPENED_STRATEGY_ID,

  activeEditorDialog: null,
  openEditorDialog: (activeEditorDialog) => set({ activeEditorDialog }),
  closeEditorDialog: () => set({ activeEditorDialog: null }),
  
  strategies: [],
  setStrategies: (strategies) => set({ strategies }),

  chartViewRange: null,
  setChartViewRange: (chartViewRange) => set({ chartViewRange }),

  // Strategy Settings Panel
  strategyProperties: null,
  setStrategyProperty: (key, value) =>
    set((state) => {
      const strategyProperties = {
        ...(state.strategyProperties || { ...DEFAULT_STRATEGY_PROPERTIES }),
        [key]: value,
      }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, strategyProperties })
      )
      return { strategyProperties }
    }),
  styleSettings: null,
  setStyleSetting: (key, value) =>
    set((state) => {
      const styleSettings = {
        ...(state.styleSettings || { ...DEFAULT_STYLE_SETTINGS }),
        [key]: value,
      }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, styleSettings })
      )
      return { styleSettings }
    }),
  visibilitySettings: null,
  setVisibilitySetting: (key, value) =>
    set((state) => {
      const visibilitySettings = {
        ...(state.visibilitySettings
          ? cloneVisibilitySettings(state.visibilitySettings)
          : cloneVisibilitySettings(DEFAULT_VISIBILITY_SETTINGS)),
        [key]: value,
      }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, visibilitySettings })
      )
      return { visibilitySettings }
    }),
  plotStyles: null,
  setPlotStyle: (plotId, style) =>
    set((state) => {
      const plotStyles = {
        ...(state.plotStyles || {}),
        [plotId]: {
          ...(state.plotStyles?.[plotId] || { ...DEFAULT_PLOT_STYLE }),
          ...style,
        },
      }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, plotStyles })
      )
      return { plotStyles }
    }),

  settingsSnapshot: null,
  snapshotStrategySettings: () =>
    set((state) => {
      return {
        settingsSnapshot: buildStrategySettingsSnapshot(state),
      }
    }),
  restoreStrategySettings: () =>
    set((state) => {
      if (!state.settingsSnapshot) return {}
      return {
        inputValues: { ...state.settingsSnapshot.inputValues },
        strategyProperties: { ...state.settingsSnapshot.strategyProperties },
        styleSettings: { ...state.settingsSnapshot.styleSettings },
        visibilitySettings: cloneVisibilitySettings(state.settingsSnapshot.visibilitySettings),
        plotStyles: clonePlotStyles(state.settingsSnapshot.plotStyles),
      }
    }),
  applyStrategySettings: () =>
    set((state) => {
      const settingsSnapshot = buildStrategySettingsSnapshot(state)
      persistStrategySettings(state.currentStrategy?.id ?? null, settingsSnapshot)
      return { settingsSnapshot }
    }),
  resetStrategySettings: () =>
    set((state) => {
      const defaults = Object.fromEntries(
        (state.inputsSchema || []).map((input) => [input.id, input.default])
      )
      const nextState = {
        inputValues: defaults,
        strategyProperties: { ...DEFAULT_STRATEGY_PROPERTIES },
        styleSettings: { ...DEFAULT_STYLE_SETTINGS },
        visibilitySettings: cloneVisibilitySettings(DEFAULT_VISIBILITY_SETTINGS),
        plotStyles: {},
      }
      persistStrategySettings(
        state.currentStrategy?.id ?? null,
        buildStrategySettingsSnapshot({ ...state, ...nextState })
      )
      return nextState
    }),
}))
