import { isAppLanguage, type AppLanguage } from '../i18n/locales'

const SETTINGS_STORAGE_KEY = 'strategy_lab_user_settings_v1'

export type WorkspaceTab =
  | 'strategies'
  | 'studio'
  | 'scan'
  | 'telegram'
  | 'library'
  | 'imports'
  | 'bots'
  | 'admin'
export type AuxPanel = 'ai' | 'monitor' | 'notifications' | null
export type BotsWorkspaceView = 'monitor' | 'builder'
export type BotsWorkspaceCompactView = 'list' | 'monitor' | 'details' | 'builder'
export type EditorWorkspaceView = 'code' | 'chart' | 'settings' | 'report' | 'console'
export type ScanWorkspaceView = 'results' | 'builder' | 'history' | 'schedules'
export type StrategyReportSubTab = 'metrics' | 'trades'
export type StrategyReportMetricsTab =
  | 'overview'
  | 'performance'
  | 'tradesAnalysis'
  | 'capital'
  | 'runups'
export type StrategyWorkspaceSmartRunStatus = 'running' | 'done' | 'error' | 'paused'
export type StrategyWorkspaceSmartRunTimelineItem = {
  id?: string
  status?: string
  stageLabel?: string
  message?: string
  detail?: string
  progress?: number
  createdAt?: number
}
export type StrategyWorkspaceSmartRunState = {
  status?: StrategyWorkspaceSmartRunStatus
  stage?: string
  label?: string
  message?: string
  detail?: string
  progress?: number
  runId?: string | null
  timeline?: StrategyWorkspaceSmartRunTimelineItem[]
  updatedAt?: number
}
export type SystemMonitorTab = 'performance' | 'system'
export type SymbolSearchSortMode =
  | 'volume'
  | 'volume_asc'
  | 'volatility'
  | 'volatility_asc'
  | 'change_desc'
  | 'change_asc'
  | 'spread_asc'
  | 'spread_desc'
  | 'last_desc'
  | 'last_asc'
  | 'tick_asc'
  | 'tick_desc'
  | 'min_notional_desc'
  | 'min_notional_asc'
  | 'alphabetical'
  | 'alphabetical_desc'
  | 'recent'

export type UserSettings = {
  language?: AppLanguage
  symbol?: string
  timeframe?: string
  autoRecalculateInputs?: boolean
  lastOpenedScriptId?: string | null
  appUi?: {
    activeWorkspace?: WorkspaceTab
    auxPanel?: AuxPanel
    aiPanelWidth?: number
    monitorPanelWidth?: number
    notificationsPanelWidth?: number
  }
  editorWorkspace?: {
    editorWidth?: number
    settingsWidth?: number
    bottomHeight?: number
    consoleHeight?: number
    isConsoleVisible?: boolean
    isInspectorCollapsed?: boolean
    compactView?: EditorWorkspaceView
  }
  strategyReport?: {
    subTab?: StrategyReportSubTab
    metricsTab?: StrategyReportMetricsTab
  }
  scanWorkspace?: {
    lastOpenedScriptId?: string | null
    view?: ScanWorkspaceView
  }
  strategyLab?: {
    scriptIds?: string[]
    selectedScriptId?: string | null
  }
  strategyWorkspace?: {
    removedScriptIds?: string[]
    smartRuns?: Record<string, StrategyWorkspaceSmartRunState>
  }
  systemMonitor?: {
    activeTab?: SystemMonitorTab
  }
  symbolSearch?: {
    activeQuote?: string
    minQuoteVolumeMillions?: number
    minVolatility?: number
    maxSpreadPercent?: number
    sortMode?: SymbolSearchSortMode
  }
  botsWorkspace?: {
    selectedBotId?: string | null
    lastOpenedScriptId?: string | null
    view?: BotsWorkspaceView
    compactView?: BotsWorkspaceCompactView
    inspectorHeight?: number
  }
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const asTrimmedString = (value: unknown) =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined

const asNullableString = (value: unknown) =>
  value === null ? null : asTrimmedString(value)

const asStringArray = (value: unknown): string[] | undefined =>
  Array.isArray(value)
    ? Array.from(
        new Set(
          value
            .map((item) => asTrimmedString(item))
            .filter((item): item is string => Boolean(item)),
        ),
      )
    : undefined

const asBoolean = (value: unknown) =>
  typeof value === 'boolean' ? value : undefined

const asFiniteNumber = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined

const asClampedProgress = (value: unknown) => {
  const numeric = asFiniteNumber(value)
  return numeric === undefined ? undefined : Math.max(0, Math.min(1, numeric))
}

const asWorkspaceTab = (value: unknown): WorkspaceTab | undefined => {
  if (value === 'editor') return 'studio'
  if (value === 'lab' || value === 'research') return 'strategies'
  if (value === 'optimizer') return 'scan'
  return value === 'strategies' ||
    value === 'studio' ||
    value === 'scan' ||
    value === 'telegram' ||
    value === 'library' ||
    value === 'imports' ||
    value === 'bots' ||
    value === 'admin'
    ? value
    : undefined
}

const asAuxPanel = (value: unknown): AuxPanel | undefined =>
  value === 'ai' || value === 'monitor' || value === 'notifications' || value === null
    ? value
    : undefined

const asBotsWorkspaceView = (value: unknown): BotsWorkspaceView | undefined =>
  value === 'monitor' || value === 'builder' ? value : undefined

const asBotsWorkspaceCompactView = (
  value: unknown
): BotsWorkspaceCompactView | undefined =>
  value === 'list' || value === 'monitor' || value === 'details' || value === 'builder'
    ? value
    : undefined

const asEditorWorkspaceView = (value: unknown): EditorWorkspaceView | undefined =>
  value === 'code' ||
  value === 'chart' ||
  value === 'settings' ||
  value === 'report' ||
  value === 'console'
    ? value
    : undefined

const asScanWorkspaceView = (value: unknown): ScanWorkspaceView | undefined =>
  value === 'results' || value === 'builder' || value === 'history' || value === 'schedules'
    ? value
    : undefined

const asStrategyReportSubTab = (value: unknown): StrategyReportSubTab | undefined =>
  value === 'metrics' || value === 'trades' ? value : undefined

const asStrategyReportMetricsTab = (
  value: unknown
): StrategyReportMetricsTab | undefined =>
  value === 'overview' ||
  value === 'performance' ||
  value === 'tradesAnalysis' ||
  value === 'capital' ||
  value === 'runups'
    ? value
    : undefined

const asSystemMonitorTab = (value: unknown): SystemMonitorTab | undefined =>
  value === 'performance' || value === 'system' ? value : undefined

const asSmartRunStatus = (value: unknown): StrategyWorkspaceSmartRunStatus | undefined =>
  value === 'running' || value === 'done' || value === 'error' || value === 'paused'
    ? value
    : undefined

const sanitizeSmartRunTimeline = (
  value: unknown
): StrategyWorkspaceSmartRunTimelineItem[] | undefined => {
  if (!Array.isArray(value)) return undefined
  const items = value
    .slice(-6)
    .map((raw) => {
      if (!isPlainObject(raw)) return null
      const item: StrategyWorkspaceSmartRunTimelineItem = {
        id: asTrimmedString(raw.id),
        status: asTrimmedString(raw.status),
        stageLabel: asTrimmedString(raw.stageLabel),
        message: asTrimmedString(raw.message),
        detail: asTrimmedString(raw.detail),
        progress: asClampedProgress(raw.progress),
        createdAt: asFiniteNumber(raw.createdAt),
      }
      return item
    })
    .filter((item): item is StrategyWorkspaceSmartRunTimelineItem => Boolean(item))
  return items.length > 0 ? items : undefined
}

const sanitizeSmartRuns = (
  value: unknown
): Record<string, StrategyWorkspaceSmartRunState> | undefined => {
  if (!isPlainObject(value)) return undefined
  const entries = Object.entries(value)
    .map(([scriptId, raw]) => {
      const normalizedScriptId = asTrimmedString(scriptId)
      if (!normalizedScriptId || !isPlainObject(raw)) return null
      const state: StrategyWorkspaceSmartRunState = {
        status: asSmartRunStatus(raw.status),
        stage: asTrimmedString(raw.stage),
        label: asTrimmedString(raw.label),
        message: asTrimmedString(raw.message),
        detail: asTrimmedString(raw.detail),
        progress: asClampedProgress(raw.progress),
        runId: asNullableString(raw.runId),
        timeline: sanitizeSmartRunTimeline(raw.timeline),
        updatedAt: asFiniteNumber(raw.updatedAt),
      }
      return [normalizedScriptId, state] as const
    })
    .filter((entry): entry is readonly [string, StrategyWorkspaceSmartRunState] =>
      Boolean(entry)
    )
  return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

const asSymbolSearchSortMode = (value: unknown): SymbolSearchSortMode | undefined =>
  value === 'volume' ||
  value === 'volume_asc' ||
  value === 'volatility' ||
  value === 'volatility_asc' ||
  value === 'change_desc' ||
  value === 'change_asc' ||
  value === 'spread_asc' ||
  value === 'spread_desc' ||
  value === 'last_desc' ||
  value === 'last_asc' ||
  value === 'tick_asc' ||
  value === 'tick_desc' ||
  value === 'min_notional_desc' ||
  value === 'min_notional_asc' ||
  value === 'alphabetical' ||
  value === 'alphabetical_desc' ||
  value === 'recent'
    ? value
    : undefined

const sanitizeUserSettings = (value: unknown): UserSettings => {
  if (!isPlainObject(value)) {
    return {}
  }

  const appUi = isPlainObject(value.appUi)
    ? {
        activeWorkspace: asWorkspaceTab(value.appUi.activeWorkspace),
        auxPanel: asAuxPanel(value.appUi.auxPanel),
        aiPanelWidth: asFiniteNumber(value.appUi.aiPanelWidth),
        monitorPanelWidth: asFiniteNumber(value.appUi.monitorPanelWidth),
        notificationsPanelWidth: asFiniteNumber(value.appUi.notificationsPanelWidth),
      }
    : undefined

  const editorWorkspace = isPlainObject(value.editorWorkspace)
    ? {
        editorWidth: asFiniteNumber(value.editorWorkspace.editorWidth),
        settingsWidth: asFiniteNumber(value.editorWorkspace.settingsWidth),
        bottomHeight: asFiniteNumber(value.editorWorkspace.bottomHeight),
        consoleHeight: asFiniteNumber(value.editorWorkspace.consoleHeight),
        isConsoleVisible: asBoolean(value.editorWorkspace.isConsoleVisible),
        isInspectorCollapsed: asBoolean(value.editorWorkspace.isInspectorCollapsed),
        compactView: asEditorWorkspaceView(value.editorWorkspace.compactView),
      }
    : undefined

  const strategyReport = isPlainObject(value.strategyReport)
    ? {
        subTab: asStrategyReportSubTab(value.strategyReport.subTab),
        metricsTab: asStrategyReportMetricsTab(value.strategyReport.metricsTab),
      }
    : undefined

  const systemMonitor = isPlainObject(value.systemMonitor)
    ? {
        activeTab: asSystemMonitorTab(value.systemMonitor.activeTab),
      }
    : undefined

  const scanWorkspaceSource = isPlainObject(value.scanWorkspace)
    ? value.scanWorkspace
    : isPlainObject(value.optimizerWorkspace)
      ? value.optimizerWorkspace
      : undefined

  const scanWorkspace = scanWorkspaceSource
    ? {
        lastOpenedScriptId: asNullableString(scanWorkspaceSource.lastOpenedScriptId),
        view: asScanWorkspaceView(scanWorkspaceSource.view),
      }
    : undefined

  const strategyLabSource = isPlainObject(value.strategyLab)
    ? value.strategyLab
    : isPlainObject(value.strategyResearch)
      ? value.strategyResearch
      : undefined

  const strategyLab = strategyLabSource
    ? {
        scriptIds: asStringArray(strategyLabSource.scriptIds),
        selectedScriptId: asNullableString(strategyLabSource.selectedScriptId),
      }
    : undefined

  const strategyWorkspace = isPlainObject(value.strategyWorkspace)
    ? {
        removedScriptIds: asStringArray(value.strategyWorkspace.removedScriptIds),
        smartRuns: sanitizeSmartRuns(value.strategyWorkspace.smartRuns),
      }
    : undefined

  const symbolSearch = isPlainObject(value.symbolSearch)
    ? {
        activeQuote: asTrimmedString(value.symbolSearch.activeQuote),
        minQuoteVolumeMillions: asFiniteNumber(value.symbolSearch.minQuoteVolumeMillions),
        minVolatility: asFiniteNumber(value.symbolSearch.minVolatility),
        maxSpreadPercent: asFiniteNumber(value.symbolSearch.maxSpreadPercent),
        sortMode: asSymbolSearchSortMode(value.symbolSearch.sortMode),
      }
    : undefined

  const botsWorkspace = isPlainObject(value.botsWorkspace)
    ? {
        selectedBotId:
          value.botsWorkspace.selectedBotId === null
            ? null
            : asTrimmedString(value.botsWorkspace.selectedBotId),
        lastOpenedScriptId: asNullableString(value.botsWorkspace.lastOpenedScriptId),
        view: asBotsWorkspaceView(value.botsWorkspace.view),
        compactView: asBotsWorkspaceCompactView(value.botsWorkspace.compactView),
        inspectorHeight: asFiniteNumber(value.botsWorkspace.inspectorHeight),
      }
    : undefined

  return {
    language: isAppLanguage(value.language) ? value.language : undefined,
    symbol: asTrimmedString(value.symbol),
    timeframe: asTrimmedString(value.timeframe),
    autoRecalculateInputs: asBoolean(value.autoRecalculateInputs),
    lastOpenedScriptId: asNullableString(value.lastOpenedScriptId),
    appUi,
    editorWorkspace,
    strategyReport,
    scanWorkspace,
    strategyLab,
    strategyWorkspace,
    systemMonitor,
    symbolSearch,
    botsWorkspace,
  }
}

const mergeUserSettings = (previous: UserSettings, next: Partial<UserSettings>): UserSettings => ({
  ...previous,
  ...next,
  appUi: next.appUi ? { ...previous.appUi, ...next.appUi } : previous.appUi,
  editorWorkspace: next.editorWorkspace
    ? { ...previous.editorWorkspace, ...next.editorWorkspace }
    : previous.editorWorkspace,
  strategyReport: next.strategyReport
    ? { ...previous.strategyReport, ...next.strategyReport }
    : previous.strategyReport,
  scanWorkspace: next.scanWorkspace
    ? { ...previous.scanWorkspace, ...next.scanWorkspace }
    : previous.scanWorkspace,
  strategyLab: next.strategyLab
    ? { ...previous.strategyLab, ...next.strategyLab }
    : previous.strategyLab,
  strategyWorkspace: next.strategyWorkspace
    ? { ...previous.strategyWorkspace, ...next.strategyWorkspace }
    : previous.strategyWorkspace,
  systemMonitor: next.systemMonitor
    ? { ...previous.systemMonitor, ...next.systemMonitor }
    : previous.systemMonitor,
  symbolSearch: next.symbolSearch
    ? { ...previous.symbolSearch, ...next.symbolSearch }
    : previous.symbolSearch,
  botsWorkspace: next.botsWorkspace
    ? { ...previous.botsWorkspace, ...next.botsWorkspace }
    : previous.botsWorkspace,
})

export const readUserSettings = (): UserSettings => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY)
    return raw ? sanitizeUserSettings(JSON.parse(raw)) : {}
  } catch {
    return {}
  }
}

export const writeUserSettings = (settings: UserSettings) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify(sanitizeUserSettings(settings))
    )
  } catch {
    // Ignore storage failures (private mode, quota, etc.).
  }
}

export const updateUserSettings = (patch: Partial<UserSettings>) => {
  const previous = readUserSettings()
  writeUserSettings(mergeUserSettings(previous, patch))
}
