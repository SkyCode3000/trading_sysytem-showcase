import type {
  CompileLogEntry,
  Diagnostic,
  InputSchema,
  RealtimeDelta,
  RealtimeSnapshot,
  ScriptMetadata,
  Syminfo,
} from '../lib/api'
import type {
  BacktestResult,
  ChartViewRange,
  EditorDialog,
  OhlcvBar,
  SavedScript,
} from './appStore.types'
import type { StrategyXRaySnapshot } from '../lib/strategyXRay'
import type {
  PlotStyle,
  StrategyProperties,
  StrategySettingsSnapshot,
  StyleSettings,
  VisibilitySettings,
} from './strategySettings'

export interface AiBacktestContext {
  result: BacktestResult | null
  symbol: string
  timeframe: string
  rangeLabel?: string | null
  updatedAt: number
}

export type BacktestRunProgressStage =
  | 'compile'
  | 'engine_check'
  | 'history_load'
  | 'backtest'
  | 'realtime_start'

export interface BacktestRunProgress {
  clientRunId?: string | null
  serverRunId?: string | null
  stage: BacktestRunProgressStage
  label: string
  detail: string
  progress: number
  stageProgress?: number | null
  step: number
  totalSteps: number
  barsCount?: number | null
  processedBars?: number | null
  totalBars?: number | null
  speedBarsPerSec?: number | null
  updatedAt: number
}

export interface AiCodeReview {
  id: string
  action: 'set_code' | 'set_code_patch'
  beforeCode: string
  afterCode: string
  validationStatus?: string | null
  validationVerdict?: string | null
  rollbackSuggested?: boolean
  symbol?: string | null
  timeframe?: string | null
  createdAt: number
}

export interface AppState {
  // Code
  code: string
  setCode: (code: string) => void
  aiCodeReview: AiCodeReview | null
  setAiCodeReview: (review: AiCodeReview | null) => void
  strategyXRay: StrategyXRaySnapshot | null
  setStrategyXRay: (snapshot: StrategyXRaySnapshot | null) => void
  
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
  aiBacktestContext: AiBacktestContext | null
  setAiBacktestContext: (context: AiBacktestContext | null) => void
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
  runProgress: BacktestRunProgress | null
  setRunProgress: (progress: BacktestRunProgress | null) => void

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
  globalError: string | null
  setGlobalError: (error: string | null) => void

  // Engine notice
  engineNotice: string | null
  setEngineNotice: (notice: string | null) => void
  
  // Compiled IR
  irId: string | null
  setIrId: (id: string | null) => void
  lastCompileKey: string | null
  setLastCompileKey: (key: string | null) => void
  
  // Current saved script
  currentScript: SavedScript | null
  setCurrentScript: (script: SavedScript | null) => void
  lastOpenedScriptId: string | null

  // Editor dialogs
  activeEditorDialog: EditorDialog | null
  openEditorDialog: (dialog: EditorDialog) => void
  closeEditorDialog: () => void
  
  // Saved scripts list
  scripts: SavedScript[]
  setScripts: (scripts: SavedScript[]) => void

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
