import { create } from 'zustand'
import { mergeSyminfo } from '../lib/syminfo'
import { normalizeTimeframe } from '../lib/timeframe'
import { updateUserSettings } from '../lib/userSettings'
import type {
  BacktestResult,
  ChartViewRange,
  EditorDialog,
  OhlcvBar,
  SavedScript,
} from './appStore.types'
import {
  applyBarsUpdate,
  mergeBars,
} from './appStore.realtime'
import {
  applyRealtimeDeltaToState,
  applyRealtimeSnapshotToState,
} from './appStore.realtimeResult'
import {
  DEFAULT_AUTO_RECALCULATE_INPUTS,
  DEFAULT_CODE,
  DEFAULT_LAST_OPENED_STRATEGY_ID,
  DEFAULT_SYMBOL,
  DEFAULT_TIMEFRAME,
} from './appStore.defaults'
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

export type { BacktestResult, ChartViewRange, EditorDialog, OhlcvBar, SavedScript }
export {
  DEFAULT_PLOT_STYLE,
  DEFAULT_STRATEGY_PROPERTIES,
  DEFAULT_STYLE_SETTINGS,
  DEFAULT_VISIBILITY_SETTINGS,
}
export type {
  PlotStyle,
  StrategyProperties,
  StrategySettingsSnapshot,
  StyleSettings,
  TimeframeRange,
  VisibilitySettings,
} from './strategySettings'

export const useAppStore = create<AppState>((set) => ({
  code: DEFAULT_CODE,
  setCode: (code) => set({ code }),
  
  symbol: DEFAULT_SYMBOL,
  setSymbol: (symbol) =>
    set((state) => {
      const nextSymbol = symbol.trim()
      updateUserSettings({ symbol: nextSymbol })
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
      updateUserSettings({ timeframe: nextTimeframe })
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
    set((state) => applyRealtimeSnapshotToState(state, snapshot)),
  applyRealtimeDelta: (delta) =>
    set((state) => applyRealtimeDeltaToState(state, delta)),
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
    set(() => {
      updateUserSettings({ autoRecalculateInputs })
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
  globalError: null,
  setGlobalError: (globalError) => set({ globalError }),

  engineNotice: null,
  setEngineNotice: (engineNotice) => set({ engineNotice }),
  
  irId: null,
  setIrId: (irId) => set({ irId }),
  lastCompileKey: null,
  setLastCompileKey: (lastCompileKey) => set({ lastCompileKey }),
  
  currentStrategy: null,
  setCurrentStrategy: (currentStrategy) => {
    const persisted = readPersistedStrategySettings(currentStrategy?.id ?? null)
    updateUserSettings({ lastOpenedStrategyId: currentStrategy?.id ?? null })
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
