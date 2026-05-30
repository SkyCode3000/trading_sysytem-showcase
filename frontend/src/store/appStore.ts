import { create } from 'zustand'
import { toUserFacingErrorMessage } from '../lib/errorMessages'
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
  DEFAULT_LAST_OPENED_SCRIPT_ID,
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
  persistStrategySettings,
} from './strategySettings'
import {
  buildMarketContextResetPatch,
  buildStrategySettingsResetPatch,
  mergePlotStylePatch,
  mergeStrategyPropertyPatch,
  mergeStyleSettingPatch,
  mergeVisibilitySettingPatch,
  persistStrategySettingsPatch,
  resolveCurrentScriptPatch,
  resolveInputsSchemaPatch,
  restoreStrategySettingsPatch,
} from './appStore.strategySettingsState'

export type { BacktestResult, ChartViewRange, EditorDialog, OhlcvBar, SavedScript }
export type { BacktestRunProgress, BacktestRunProgressStage } from './appStore.state'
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
  setCode: (code) => set({ code, strategyXRay: null }),
  aiCodeReview: null,
  setAiCodeReview: (aiCodeReview) => set({ aiCodeReview }),
  strategyXRay: null,
  setStrategyXRay: (strategyXRay) => set({ strategyXRay }),
  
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
        strategyXRay: null,
        ...buildMarketContextResetPatch(),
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
        strategyXRay: null,
        ...buildMarketContextResetPatch(),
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
      strategyXRay: null,
    })),
  aiBacktestContext: null,
  setAiBacktestContext: (aiBacktestContext) => set({ aiBacktestContext }),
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
    set((state) => resolveInputsSchemaPatch(state, inputsSchema)),
  inputValues: {},
  setInputValue: (id, value) =>
    set((state) => {
      const inputValues = { ...state.inputValues, [id]: value }
      persistStrategySettingsPatch(state, { inputValues })
      return { inputValues }
    }),
  setInputValues: (values) =>
    set((state) => {
      const nextValues =
        typeof values === 'function' ? values(state.inputValues) : values
      persistStrategySettingsPatch(state, { inputValues: nextValues })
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
  runProgress: null,
  setRunProgress: (runProgress) => set({ runProgress }),

  compileLog: [],
  setCompileLog: (compileLog) => set({ compileLog }),
  compileDiagnostics: [],
  setCompileDiagnostics: (compileDiagnostics) => set({ compileDiagnostics }),

  scriptMetadata: null,
  setScriptMetadata: (scriptMetadata) => set({ scriptMetadata }),
  
  error: null,
  setError: (error) => set({ error: toUserFacingErrorMessage(error) }),
  globalError: null,
  setGlobalError: (globalError) => set({ globalError: toUserFacingErrorMessage(globalError) }),

  engineNotice: null,
  setEngineNotice: (engineNotice) => set({ engineNotice }),
  
  irId: null,
  setIrId: (irId) => set({ irId }),
  lastCompileKey: null,
  setLastCompileKey: (lastCompileKey) => set({ lastCompileKey }),
  
  currentScript: null,
  setCurrentScript: (currentScript) => {
    updateUserSettings({ lastOpenedScriptId: currentScript?.id ?? null })
    set(resolveCurrentScriptPatch(currentScript))
  },
  lastOpenedScriptId: DEFAULT_LAST_OPENED_SCRIPT_ID,

  activeEditorDialog: null,
  openEditorDialog: (activeEditorDialog) => set({ activeEditorDialog }),
  closeEditorDialog: () => set({ activeEditorDialog: null }),
  
  scripts: [],
  setScripts: (scripts) => set({ scripts }),

  chartViewRange: null,
  setChartViewRange: (chartViewRange) => set({ chartViewRange }),

  // Strategy Settings Panel
  strategyProperties: null,
  setStrategyProperty: (key, value) =>
    set((state) => {
      const strategyProperties = mergeStrategyPropertyPatch(state, key, value)
      persistStrategySettingsPatch(state, { strategyProperties })
      return { strategyProperties }
    }),
  styleSettings: null,
  setStyleSetting: (key, value) =>
    set((state) => {
      const styleSettings = mergeStyleSettingPatch(state, key, value)
      persistStrategySettingsPatch(state, { styleSettings })
      return { styleSettings }
    }),
  visibilitySettings: null,
  setVisibilitySetting: (key, value) =>
    set((state) => {
      const visibilitySettings = mergeVisibilitySettingPatch(state, key, value)
      persistStrategySettingsPatch(state, { visibilitySettings })
      return { visibilitySettings }
    }),
  plotStyles: null,
  setPlotStyle: (plotId, style) =>
    set((state) => {
      const plotStyles = mergePlotStylePatch(state, plotId, style)
      persistStrategySettingsPatch(state, { plotStyles })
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
    set((state) => restoreStrategySettingsPatch(state)),
  applyStrategySettings: () =>
    set((state) => {
      const settingsSnapshot = buildStrategySettingsSnapshot(state)
      persistStrategySettings(state.currentScript?.id ?? null, settingsSnapshot)
      return { settingsSnapshot }
    }),
  resetStrategySettings: () =>
    set((state) => buildStrategySettingsResetPatch(state)),
}))
