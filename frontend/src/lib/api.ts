import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { authTokens } from './authTokens'

const resolveApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL
  if (envUrl) return envUrl
  if (typeof window === 'undefined') return 'http://localhost:508'
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:508`
}

const resolveCollectorApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_TV_COLLECTOR_API_URL
  if (envUrl) return envUrl
  if (typeof window === 'undefined') return 'http://localhost:509'
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:509`
}

export const API_BASE_URL = resolveApiBaseUrl()
export const TV_COLLECTOR_API_BASE_URL = resolveCollectorApiBaseUrl()
const TRADINGVIEW_PREVIEW_CACHE_BUST = '20260408-preview-fix'

const toAbsoluteApiUrl = (url: string) => {
  if (/^https?:\/\//i.test(url)) return url
  if (url.startsWith('/')) return `${API_BASE_URL}${url}`
  return `${API_BASE_URL}/${url}`
}

export interface ApiErrorPayload {
  error: string
  message: string
  span?: { line: number; col: number }
  trace?: string[]
}

export interface ApiRateLimitHeaders {
  limit?: number
  remaining?: number
  reset?: number
  retryAfter?: number
}

export class ApiClientError extends Error {
  code?: string
  status?: number
  span?: ApiErrorPayload['span']
  trace?: string[]
  rateLimit?: ApiRateLimitHeaders

  constructor(message: string) {
    super(message)
    this.name = 'ApiClientError'
  }
}

const client = axios.create({ baseURL: API_BASE_URL, timeout: 60000 })
const collectorClient = axios.create({ baseURL: TV_COLLECTOR_API_BASE_URL, timeout: 60000 })

const HEALTHCHECK_TIMEOUT_MS = 2500
const BACKTEST_TIMEOUT_MS = 180000

type RequestOptions = {
  signal?: AbortSignal
}

const requestLabel = (url?: string) => {
  if (!url) return 'Request'
  if (url.includes('/v1/compile')) return 'Compile request'
  if (url.includes('/v1/backtest')) return 'Backtest request'
  if (url.includes('/v1/realtime/')) return 'Realtime request'
  return 'Request'
}

const buildApiUnavailableMessage = (baseUrl: string, serviceLabel: string) =>
  `${serviceLabel} unreachable at ${baseUrl}. Check that the service is running and URL settings are correct.`

const preflightApiHealth = async (options?: RequestOptions) => {
  try {
    await client.get('/health', { timeout: HEALTHCHECK_TIMEOUT_MS, signal: options?.signal })
  } catch (error) {
    const healthError = new ApiClientError(buildApiUnavailableMessage(API_BASE_URL, 'API'))
    healthError.code = 'API_UNREACHABLE'
    if (axios.isAxiosError(error)) {
      healthError.status = error.response?.status
    }
    throw healthError
  }
}

const preflightCollectorHealth = async (options?: RequestOptions) => {
  try {
    await collectorClient.get('/health', {
      timeout: HEALTHCHECK_TIMEOUT_MS,
      signal: options?.signal,
    })
  } catch (error) {
    const healthError = new ApiClientError(
      buildApiUnavailableMessage(TV_COLLECTOR_API_BASE_URL, 'Collector API'),
    )
    healthError.code = 'COLLECTOR_API_UNREACHABLE'
    if (axios.isAxiosError(error)) {
      healthError.status = error.response?.status
    }
    throw healthError
  }
}

let refreshPromise: Promise<string | null> | null = null

const shouldSkipRefresh = (url?: string) => {
  if (!url) return false
  return url.includes('/v1/auth/login') || url.includes('/v1/auth/register') || url.includes('/v1/auth/refresh')
}

const getTokenExpiry = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return typeof payload.exp === 'number' ? payload.exp : null
  } catch {
    return null
  }
}

const isTokenExpiringSoon = (token: string, bufferSecs = 60): boolean => {
  const exp = getTokenExpiry(token)
  if (!exp) return true
  return exp - Math.floor(Date.now() / 1000) < bufferSecs
}

export const refreshAccessToken = async (): Promise<string | null> => {
  const accessToken = authTokens.getAccessToken()
  if (accessToken && !isTokenExpiringSoon(accessToken)) {
    return accessToken
  }

  const refreshToken = authTokens.getRefreshToken()
  if (!refreshToken) {
    authTokens.clear()
    return null
  }

  if (!refreshPromise) {
    refreshPromise = client
      .post<AuthResponse>('/v1/auth/refresh', { refresh_token: refreshToken })
      .then((res) => {
        authTokens.setTokens(res.data.access_token, res.data.refresh_token)
        return res.data.access_token
      })
      .catch(() => {
        authTokens.clear()
        return null
      })
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

const isApiErrorPayload = (value: unknown): value is ApiErrorPayload => {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.error === 'string' && typeof payload.message === 'string'
}

const parseHeaderNumber = (value: unknown): number | undefined => {
  if (Array.isArray(value)) {
    return parseHeaderNumber(value[0])
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

const readHeader = (headers: Record<string, unknown> | undefined, name: string) => {
  if (!headers) return undefined
  return headers[name.toLowerCase()]
}

const parseRateLimitHeaders = (headers: Record<string, unknown> | undefined): ApiRateLimitHeaders | undefined => {
  if (!headers) return undefined
  const limit = parseHeaderNumber(readHeader(headers, 'ratelimit-limit'))
  const remaining = parseHeaderNumber(readHeader(headers, 'ratelimit-remaining'))
  const reset = parseHeaderNumber(readHeader(headers, 'ratelimit-reset'))
  const retryAfter = parseHeaderNumber(readHeader(headers, 'retry-after'))
  if (limit === undefined && remaining === undefined && reset === undefined && retryAfter === undefined) {
    return undefined
  }
  return { limit, remaining, reset, retryAfter }
}

const formatRateLimitMessage = (message: string, rateLimit?: ApiRateLimitHeaders) => {
  if (!rateLimit) return message
  const details: string[] = []
  if (rateLimit.retryAfter !== undefined) {
    details.push(`retry after ${rateLimit.retryAfter}s`)
  } else if (rateLimit.reset !== undefined) {
    details.push(`reset in ${rateLimit.reset}s`)
  }
  if (rateLimit.limit !== undefined) {
    const remaining = rateLimit.remaining ?? 0
    details.push(`limit ${rateLimit.limit}/s, remaining ${remaining}`)
  }
  if (details.length === 0) return message
  return `${message} (${details.join(', ')})`
}

const normalizeApiError = (
  error: AxiosError,
  baseUrl: string,
  serviceLabel: string,
): Error => {
  const response = error.response
  const rateLimit = parseRateLimitHeaders(response?.headers as Record<string, unknown> | undefined)
  const payload = response?.data
  const apiPayload = isApiErrorPayload(payload) ? payload : undefined
  const status = response?.status
  const requestName = requestLabel(error.config?.url)

  if (error.code === 'ERR_CANCELED') {
    const apiError = new ApiClientError(`${requestName} was canceled.`)
    apiError.code = 'REQUEST_CANCELED'
    apiError.status = status
    return apiError
  }

  if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
    const apiError = new ApiClientError(
      `${requestName} timed out after 60s. ${serviceLabel} at ${baseUrl} did not respond in time.`
    )
    apiError.code = 'API_TIMEOUT'
    apiError.status = status
    apiError.rateLimit = rateLimit
    return apiError
  }

  if (apiPayload) {
    const formattedMessage =
      apiPayload.error === 'API_RATE_LIMIT'
        ? `API_RATE_LIMIT: ${formatRateLimitMessage(apiPayload.message, rateLimit)}`
        : apiPayload.message
    const apiError = new ApiClientError(formattedMessage)
    apiError.code = apiPayload.error
    apiError.status = status
    apiError.span = apiPayload.span
    apiError.trace = apiPayload.trace
    apiError.rateLimit = rateLimit
    return apiError
  }

  if (!response) {
    const apiError = new ApiClientError(buildApiUnavailableMessage(baseUrl, serviceLabel))
    apiError.code = 'API_UNREACHABLE'
    return apiError
  }

  if (status === 413) {
    const apiError = new ApiClientError(
      `${requestName} payload is too large for ${serviceLabel} limit at ${baseUrl}.`
    )
    apiError.code = 'API_PAYLOAD_TOO_LARGE'
    apiError.status = status
    return apiError
  }

  if (status) {
    const apiError = new ApiClientError(error.message || `Request failed (${status})`)
    apiError.status = status
    apiError.rateLimit = rateLimit
    return apiError
  }

  return new ApiClientError(error.message || 'Network error')
}

const attachAuthInterceptors = (
  instance: typeof client,
  baseUrl: string,
  serviceLabel: string,
) => {
  instance.interceptors.request.use((config) => {
    const token = authTokens.getAccessToken()
    if (token) {
      config.headers = config.headers ?? {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  })

  instance.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const response = error.response
      const config = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined
      if (
        response?.status === 401 &&
        config &&
        !config._retry &&
        !shouldSkipRefresh(config.url)
      ) {
        config._retry = true
        const newToken = await refreshAccessToken()
        if (newToken) {
          config.headers = config.headers ?? {}
          config.headers.Authorization = `Bearer ${newToken}`
          return instance(config)
        }
      }
      return Promise.reject(normalizeApiError(error, baseUrl, serviceLabel))
    }
  )
}

attachAuthInterceptors(client, API_BASE_URL, 'API')
attachAuthInterceptors(collectorClient, TV_COLLECTOR_API_BASE_URL, 'Collector API')

export interface CompileResponse {
  ir_id: string
  inputs_schema: InputSchema[]
  diagnostics: Diagnostic[]
  compile_log: CompileLogEntry[]
  script_metadata: ScriptMetadata
  engine_version: string
  engine_semantics_version: string
  performance?: CompilePerformance
}

export interface PerformanceStage {
  name: string
  duration_ms: number
}

export interface CompilePerformance {
  total_ms: number
  stages: PerformanceStage[]
  counts: {
    tokens: number
    inputs: number
    instructions: number
    functions: number
  }
  from_cache: boolean
}

export interface RuntimePerformance {
  total_ms: number
  setup_ms: number
  reconstruct_ms: number
  transform_ms: number
  execute_ms: number
  plot_ms: number
  equity_ms: number
  finalize_ms: number
  bars_in: number
  bars_out: number
  bars: number
  bars_processed_total: number
  is_realtime: boolean
  avg_bar_ms: number
  bars_per_sec: number
}

export interface PerformanceSummary {
  compile?: CompilePerformance
  runtime?: RuntimePerformance
}

export interface CompileLogEntry {
  level: string
  message: string
  line?: number
  col?: number
}

export interface ScriptMetadata {
  title?: string | null
  shorttitle?: string | null
  overlay: boolean
  format?: string | null
  precision?: number | null
  scale?: string | null
  timeframe?: string | null
  timeframe_gaps?: boolean | null
  explicit_plot_zorder?: boolean | null
  behind_chart?: boolean | null
}

export interface Syminfo {
  mintick?: number | null
  minmove?: number | null
  pricescale?: number | null
  timezone?: string | null
  session?: string | null
  ticker?: string | null
  tickerid?: string | null
  prefix?: string | null
  currency?: string | null
  basecurrency?: string | null
  description?: string | null
  symbol_type?: string | null
  volumetype?: string | null
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  expires_in: number
}

export interface MeResponse {
  id: string
  email: string
  display_name?: string | null
}

export interface ProfileResponse {
  id: string
  email: string
  display_name?: string | null
  locale?: string | null
  timezone?: string | null
  theme_id?: string | null
  settings?: Record<string, unknown>
}

export interface UserNotification {
  id: string
  category: string
  severity: string
  title: string
  message: string
  source_kind?: string | null
  source_id?: string | null
  payload: Record<string, unknown>
  read_at?: number | null
  created_at: number
}

export interface NotificationsResponse {
  notifications: UserNotification[]
  unread_count: number
}

export interface NotificationChannelSettings {
  in_app_enabled: boolean
  telegram_enabled: boolean
  telegram_chat_id?: string | null
  telegram_available: boolean
  telegram_source: 'personal_bot' | 'workspace_default' | 'not_configured' | string
}

export interface NotificationGroupSettings {
  strategy_compile_enabled: boolean
  optimizer_enabled: boolean
  bot_status_enabled: boolean
}

export interface NotificationEventSettings {
  strategy_compile_queued_enabled: boolean
  strategy_compile_started_enabled: boolean
  strategy_compile_completed_enabled: boolean
  strategy_compile_failed_enabled: boolean
  optimizer_queued_enabled: boolean
  optimizer_started_enabled: boolean
  optimizer_canceling_enabled: boolean
  optimizer_completed_enabled: boolean
  optimizer_failed_enabled: boolean
  optimizer_canceled_enabled: boolean
  bot_running_enabled: boolean
  bot_stopped_enabled: boolean
  bot_error_enabled: boolean
}

export interface NotificationSettingsResponse {
  channels: NotificationChannelSettings
  groups: NotificationGroupSettings
  events: NotificationEventSettings
}

export interface NotificationSettingsUpdateRequest {
  channels?: Partial<{
    in_app_enabled: boolean
    telegram_enabled: boolean
    telegram_chat_id: string | null
  }>
  groups?: Partial<NotificationGroupSettings>
  events?: Partial<NotificationEventSettings>
}

export interface TelegramSettingsResponse {
  bot_token?: string | null
  personal_bot_configured: boolean
  default_bot_available: boolean
  delivery_available: boolean
}

export interface InputSchema {
  id: string
  title: string
  type: string
  param_type?: string
  input_kind?: string
  default: unknown
  min?: number
  max?: number
  step?: number
  options?: Array<string | number | boolean>
  tooltip?: string | null
  inline?: string | null
  group?: string | null
  display?: number | null
  confirm?: boolean | null
  active?: boolean | null
}

export interface Diagnostic {
  severity: string
  message: string
  line: number
  col: number
}

export interface BacktestResponse {
  run_id: string
  run_hash: string
  engine_version: string
  engine_semantics_version: string
  pine_version: string
  ir_version: string
  builtins_version: string
  engine_used?: string
  engine_attempted?: string
  engine_fallback_reason?: string
  syminfo?: Syminfo
  metrics: MetricsResponse | null
  trades: TradeResponse[]
  equity_curve: number[]
  plots: Record<string, (number | null)[]>
  plot_colors?: Record<string, (number | null)[]>
  hlines?: HlineDef[]
  fills?: FillDef[]
  bgcolors?: (number | null)[]
  barcolors?: (number | null)[]
  plot_candles?: CandlePlot[]
  plot_bars?: BarPlot[]
  plot_definitions?: PlotDef[]
  logs?: string[]
  lines?: LineObject[]
  labels?: LabelObject[]
  boxes?: BoxObject[]
  tables?: TableObject[]
  polylines?: PolylineObject[]
  linefills?: LineFillObject[]
  performance?: PerformanceSummary
}

export interface SymbolsResponse {
  symbols: string[]
}

export interface SymbolMarketStat {
  symbol: string
  open_price?: number | null
  high_price?: number | null
  low_price?: number | null
  last_price?: number | null
  price_change_percent?: number | null
  quote_volume?: number | null
  volatility_percent?: number | null
  bid_price?: number | null
  ask_price?: number | null
  spread_percent?: number | null
  tick_size?: number | null
  min_notional?: number | null
}

export interface SymbolMarketStatsResponse {
  stats: SymbolMarketStat[]
}

export interface TimeframesResponse {
  timeframes: string[]
}

export interface RealtimeStartResponse {
  session_id: string
  engine_version: string
  engine_semantics_version: string
  pine_version: string
  ir_version: string
  builtins_version: string
  history_bars: number
  snapshot: RealtimeSnapshot
  performance?: PerformanceSummary
}

export interface RealtimeUpdateResponse {
  session_id: string
  delta: RealtimeDelta
  snapshot?: RealtimeSnapshot
}

export interface RealtimeHistoryResponse {
  session_id: string
  history_bars: number
  snapshot: RealtimeSnapshot
  bars?: BarData[]
  performance?: PerformanceSummary
}

export interface IndexedValue<T> {
  index: number
  value?: T | null
}

export interface ObjectDelta<T> {
  added: T[]
  updated: T[]
  removed: number[]
}

export interface CandleDelta {
  id: string
  index: number
  open?: number | null
  high?: number | null
  low?: number | null
  close?: number | null
  color?: number | null
  wickcolor?: number | null
  bordercolor?: number | null
}

export interface BarDelta {
  id: string
  index: number
  open?: number | null
  high?: number | null
  low?: number | null
  close?: number | null
  color?: number | null
}

export interface RealtimeDelta {
  bar_index: number
  bar_time?: number | null
  plots: Record<string, IndexedValue<number>[]>
  bgcolors: IndexedValue<number>[]
  barcolors: IndexedValue<number>[]
  equity_curve: IndexedValue<number>[]
  plot_candles: CandleDelta[]
  plot_bars: BarDelta[]
  hlines?: HlineDef[]
  fills?: FillDef[]
  plot_definitions?: PlotDef[]
  lines: ObjectDelta<LineObject>
  labels: ObjectDelta<LabelObject>
  boxes: ObjectDelta<BoxObject>
  tables: ObjectDelta<TableObject>
  polylines: ObjectDelta<PolylineObject>
  linefills: ObjectDelta<LineFillObject>
  alerts: unknown[]
  alert_definitions?: unknown[]
  alert_conditions: unknown[]
  strategy_state?: unknown
  metrics?: MetricsResponse | null
}

export interface RealtimeSnapshot {
  bar_index: number
  bar_time?: number | null
  syminfo?: Syminfo
  plots: Record<string, (number | null)[]>
  hlines: HlineDef[]
  fills: FillDef[]
  equity_curve: number[]
  bgcolors: (number | null)[]
  barcolors: (number | null)[]
  plot_candles: CandlePlot[]
  plot_bars: BarPlot[]
  plot_definitions: PlotDef[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  tables: TableObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
  alerts: unknown[]
  alert_definitions: unknown[]
  alert_conditions: unknown[]
  strategy_state?: unknown
  metrics?: MetricsResponse | null
}

export interface EngineCompatResponse {
  supported: boolean
  engine: string
  reason?: string
}

export interface MetricsResponse {
  net_profit: number
  net_profit_percent: number
  gross_profit: number
  gross_loss: number
  total_trades: number
  winning_trades: number
  losing_trades: number
  win_rate: number
  profit_factor: number
  max_drawdown: number
  max_drawdown_percent: number
  sharpe_ratio: number
}

export interface TradeResponse {
  entry_bar: number
  entry_time: number
  entry_price: number
  entry_equity: number
  exit_bar: number
  exit_time: number
  exit_price: number
  qty: number
  direction: string
  pnl: number
  commission: number
  entry_id: string
  exit_id?: string | null
  entry_comment?: string | null
  exit_comment?: string | null
  max_drawdown: number
  max_drawdown_percent: number
  max_runup: number
  max_runup_percent: number
  id: string
}

export interface PlotDef {
  id: string
  title: string
  plot_type: PlotType
  color?: number | null
  linewidth: number
  style: PlotStyle
  trackprice: boolean
  histbase?: number | null
  offset: number
  join?: boolean | null
  editable?: boolean | null
  show_last?: number | null
  display?: number | null
  format?: string | null
  precision?: number | null
  force_overlay?: boolean | null
  style_code?: number | null
}

export type PlotType =
  | 'Line'
  | 'Histogram'
  | 'Cross'
  | 'Circle'
  | 'Columns'
  | 'Area'
  | 'AreaBr'
  | 'LineBr'
  | 'Stepline'
  | 'SteplineWithDiamonds'
  | 'SteplineBr'

export type PlotStyle =
  | 'Solid'
  | 'Dotted'
  | 'Dashed'
  | 'ArrowLeft'
  | 'ArrowRight'
  | 'ArrowBoth'

export interface HlineDef {
  price: number
  title: string
  color: number
  linestyle: PlotStyle
  linewidth: number
}

export interface FillDef {
  plot1_id: string
  plot2_id: string
  color: number
  title?: string | null
}

export interface CandlePlot {
  id: string
  title: string
  open: (number | null)[]
  high: (number | null)[]
  low: (number | null)[]
  close: (number | null)[]
  color: (number | null)[]
  wickcolor: (number | null)[]
  bordercolor: (number | null)[]
}

export interface BarPlot {
  id: string
  title: string
  open: (number | null)[]
  high: (number | null)[]
  low: (number | null)[]
  close: (number | null)[]
  color: (number | null)[]
}

export interface LineObject {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  xloc?: string | null
  extend?: number | null
  color?: number | null
  style?: number | null
  width: number
  force_overlay: boolean
}

export interface LabelObject {
  id: number
  x: number
  y: number
  text: string
  xloc?: string | null
  yloc?: string | null
  color?: number | null
  style?: number | null
  textcolor?: number | null
  size?: number | null
  textalign?: number | null
  tooltip: string
  text_font_family?: number | null
  force_overlay: boolean
  text_formatting?: number | null
}

export interface BoxObject {
  id: number
  left: number
  top: number
  right: number
  bottom: number
  border_color?: number | null
  border_width: number
  border_style?: number | null
  extend?: number | null
  xloc?: string | null
  bgcolor?: number | null
  text: string
  text_size?: number | null
  text_color?: number | null
  text_halign?: number | null
  text_valign?: number | null
  text_wrap?: number | null
  text_font_family?: number | null
  text_formatting?: number | null
  force_overlay: boolean
}

export interface TableCell {
  text: string
  width: number
  height: number
  text_color?: number | null
  text_halign?: number | null
  text_valign?: number | null
  text_size: number
  bgcolor?: number | null
  tooltip: string
  text_font_family?: number | null
  text_formatting?: number | null
  is_merged: boolean
  merge_start_col: number
  merge_start_row: number
  merge_end_col: number
  merge_end_row: number
}

export interface TableObject {
  id: number
  position: number
  columns: number
  rows: number
  bgcolor?: number | null
  frame_color?: number | null
  frame_width: number
  border_color?: number | null
  border_width: number
  force_overlay: boolean
  cells: Record<string, TableCell>
}

export interface ChartPoint {
  index: number
  time: number
  price: number
}

export interface PolylineObject {
  id: number
  points: ChartPoint[]
  curved: boolean
  closed: boolean
  xloc?: string | null
  line_color?: number | null
  fill_color?: number | null
  line_style?: number | null
  line_width: number
  force_overlay: boolean
}

export interface LineFillObject {
  id: number
  line1: number
  line2: number
  color?: number | null
}

export interface DataResponse {
  symbol: string
  timeframe: string
  bars: BarData[]
  syminfo?: Syminfo
}

export interface BarData {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface MarketTick {
  time: number
  price: number
  volume: number
}

export interface ScriptSummaryResponse {
  id: string
  name: string
  kind: string
  is_public: boolean
  version: number
  created_at: number
  updated_at: number
}

export interface ScriptResponse extends ScriptSummaryResponse {
  code: string
}

export type StrategyResponse = ScriptResponse

export interface TradingViewSearchItem {
  external_id: string
  uuid?: string | null
  name: string
  author_username?: string | null
  description?: string | null
  detail_url: string
  chart_url?: string | null
  preview_image_url?: string | null
  script_type?: string | null
  script_access?: string | null
  script_id_part?: string | null
  version?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  source_created_at?: number | null
  source_updated_at?: number | null
  raw_search_item: Record<string, unknown>
}

export interface TradingViewSearchResponse {
  search_url: string
  pages_scanned: number
  query?: string | null
  script_type: string
  total_results: number
  total_available_results?: number | null
  total_available_pages?: number | null
  items: TradingViewSearchItem[]
}

export interface TradingViewImportedStrategy {
  strategy_id: string
  strategy_name: string
  strategy_kind: string
  strategy_version: number
  strategy_created_at: number
  strategy_updated_at: number
  provider: string
  remote_name: string
  external_id: string
  detail_url: string
  chart_url?: string | null
  preview_image_url?: string | null
  script_id_part?: string | null
  version_maj?: number | null
  script_type?: string | null
  author_username?: string | null
  description?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  downloads_count?: number | null
  source_access?: string | null
  source_created_at?: number | null
  source_updated_at?: number | null
  stored_comments_count: number
  engine_last_status?: string | null
  engine_last_stage?: string | null
  engine_last_message?: string | null
  engine_last_error?: string | null
  engine_last_failure_at?: number | null
  engine_debug_required: boolean
  tv_parity_status?: string | null
  tv_parity_summary?: string | null
  tv_parity_message?: string | null
  tv_parity_target?: string | null
  tv_parity_checked_at?: number | null
  tv_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_parity_status?: string | null
  cpu_gpu_parity_summary?: string | null
  cpu_gpu_parity_message?: string | null
  cpu_gpu_parity_checked_at?: number | null
  cpu_gpu_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_exact_parity_status?: string | null
  cpu_gpu_exact_parity_summary?: string | null
  cpu_gpu_exact_parity_message?: string | null
  cpu_gpu_exact_parity_checked_at?: number | null
  cpu_gpu_exact_parity_metrics?: Record<string, unknown> | null
  cpu_gpu_fast_parity_status?: string | null
  cpu_gpu_fast_parity_summary?: string | null
  cpu_gpu_fast_parity_message?: string | null
  cpu_gpu_fast_parity_checked_at?: number | null
  cpu_gpu_fast_parity_metrics?: Record<string, unknown> | null
  performance_status?: string | null
  performance_summary?: string | null
  performance_message?: string | null
  performance_target?: string | null
  performance_checked_at?: number | null
  cpu_runtime_ms?: number | null
  gpu_exact_runtime_ms?: number | null
  gpu_fast_runtime_ms?: number | null
  last_tv_run_session_id?: string | null
  golden_screenshot_artifact_url?: string | null
  local_screenshot_artifact_url?: string | null
  golden_report_artifact_url?: string | null
  local_report_artifact_url?: string | null
  bars_artifact_url?: string | null
  trades_artifact_url?: string | null
  logs_artifact_url?: string | null
  metadata_created_at: number
  metadata_updated_at: number
}

export type TradingViewImportArtifactKind =
  | 'report'
  | 'local_report'
  | 'bars'
  | 'logs'
  | 'trades'
  | 'screenshot'
  | 'local_screenshot'

export interface TradingViewImportResponse {
  strategy: ScriptResponse
  source_metadata: TradingViewImportedStrategy
  queued_compile: boolean
}

export interface TradingViewCollectorConfig {
  include_all_results: boolean
  include_strategies: boolean
  include_indicators: boolean
  include_libraries: boolean
  include_recent_sort: boolean
  include_default_sort: boolean
  queue_compile_after_import: boolean
  pages_per_feed: number
  continuous: boolean
  request_delay_ms: number
  cycle_delay_ms: number
}

export interface TradingViewCollectorLogEntry {
  timestamp: number
  level: string
  message: string
}

export interface TradingViewRunArtifact {
  kind: string
  file_name: string
  path: string
  download_url: string
  content_type: string
  size_bytes: number
}

export interface TradingViewRunLogEntry {
  timestamp: number
  level: string
  message: string
}

export interface TradingViewRunSnapshot {
  session_id: string
  status: 'idle' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | string
  stop_requested: boolean
  strategy_id?: string | null
  strategy_name?: string | null
  strategy_kind?: string | null
  symbol: string
  timeframe: string
  stage: string
  require_auth: boolean
  allow_login: boolean
  headless: boolean
  output_dir?: string | null
  report_path?: string | null
  local_report_path?: string | null
  bars_json_path?: string | null
  logs_csv_path?: string | null
  trades_xlsx_path?: string | null
  screenshot_path?: string | null
  golden_screenshot_path?: string | null
  local_screenshot_path?: string | null
  artifacts: TradingViewRunArtifact[]
  started_at?: number | null
  updated_at: number
  finished_at?: number | null
  exit_code?: number | null
  last_error?: string | null
  recent_logs: TradingViewRunLogEntry[]
}

export interface TradingViewRunStatusResponse {
  snapshot: TradingViewRunSnapshot
}

export interface TradingViewCollectorSnapshot {
  session_id: string
  status: 'idle' | 'running' | 'stopping' | 'stopped' | 'completed' | 'failed' | string
  stop_requested: boolean
  config: TradingViewCollectorConfig
  cycle_index: number
  feeds_started: number
  feeds_completed: number
  pages_scanned: number
  results_seen: number
  imported_count: number
  updated_count: number
  queued_compile_count: number
  skipped_existing_count: number
  duplicate_count: number
  ignored_count: number
  failed_import_count: number
  current_phase: string
  current_query?: string | null
  current_script_type?: string | null
  current_sort?: string | null
  current_page?: number | null
  current_url?: string | null
  current_item_name?: string | null
  current_item_kind?: string | null
  started_at?: number | null
  updated_at: number
  finished_at?: number | null
  last_error?: string | null
  recent_logs: TradingViewCollectorLogEntry[]
}

export interface TradingViewCollectorStatusResponse {
  snapshot: TradingViewCollectorSnapshot
  cursor_ms?: number
  import_updates?: TradingViewImportedStrategy[]
  ignored_updates?: TradingViewIgnoredAttempt[]
}

export interface TradingViewCollectorServiceSnapshot {
  state: 'offline' | 'starting' | 'online' | 'external' | string
  reachable: boolean
  launched_by_app: boolean
  pid?: number | null
  started_at?: number | null
  service_url: string
  executable_path?: string | null
  last_error?: string | null
}

export interface TradingViewCollectorServiceStatusResponse {
  snapshot: TradingViewCollectorServiceSnapshot
}

export interface TradingViewImportUpsertEvent {
  item: TradingViewImportedStrategy
  queued_compile: boolean
  outcome: 'created' | 'updated' | 'unchanged' | string
}

export interface TradingViewIgnoredAttempt {
  provider: string
  external_id: string
  remote_name: string
  detail_url: string
  script_type?: string | null
  author_username?: string | null
  status_code?: number | null
  reason: string
  last_session_id?: string | null
  last_cycle_index?: number | null
  last_feed_script_type?: string | null
  last_sort?: string | null
  last_page?: number | null
  occurrence_count: number
  first_seen_at: number
  last_seen_at: number
  created_at: number
  updated_at: number
}

export interface TradingViewIgnoredAttemptUpsertEvent {
  item: TradingViewIgnoredAttempt
}

export interface TradingViewImportsResponse {
  items: TradingViewImportedStrategy[]
  cursor_ms: number
}

export interface TradingViewIgnoredAttemptsResponse {
  items: TradingViewIgnoredAttempt[]
}

export interface TradingViewRecheckImportsResponse {
  scope: 'all' | 'incorrect' | 'pending' | string
  total_candidates: number
  queued_count: number
  items: StrategyCompileStatus[]
}

export interface TradingViewStoredComment {
  strategy_id: string
  provider: string
  comment_id: number
  parent_comment_id?: number | null
  root_comment_id: number
  depth: number
  body_text: string
  source_created_at: number
  editable_until?: number | null
  likes_count?: number | null
  user_vote?: number | null
  author_external_id?: number | null
  author_username?: string | null
  author_avatar_url?: string | null
  is_hidden: boolean
  platform?: string | null
  platform_link_url?: string | null
  platform_link_text?: string | null
  sort_index: number
}

export interface TradingViewCommentsResponse {
  strategy_id: string
  total_comments: number
  items: TradingViewStoredComment[]
}

export interface StrategyCompileArtifact {
  id: string
  label: string
  kind: string
  file_name: string
  download_url: string
  size_bytes: number
  kernel_flavor?: string | null
  entry_point?: string | null
  register_count?: number | null
  max_threads_per_block?: number | null
  variable_count?: number | null
  hist_depth?: number | null
  hist_slot_count?: number | null
  ta_state_doubles?: number | null
  metric_count?: number | null
}

export interface StrategyCompileStatus {
  job_id: string
  strategy_id: string
  strategy_name: string
  version: number
  status: string
  stage: string
  progress?: number | null
  message?: string | null
  ir_id?: string | null
  ir_hash?: string | null
  cuda_ready: boolean
  cuda_fast_ready: boolean
  cuda_supported?: boolean | null
  cuda_reason?: string | null
  cuda_fast_reason?: string | null
  artifacts: StrategyCompileArtifact[]
  created_at: number
  updated_at: number
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
}

export interface BotResponse {
  id: string
  strategy_id?: string | null
  status: string
  symbol: string
  timeframe: string
  mode: string
  config: Record<string, unknown>
  created_at: number
  updated_at: number
  stats?: BotStats | null
}

export interface BotStats {
  realized_pnl: number
  unrealized_pnl: number
  net_pnl: number
  position_qty: number
  position_avg_price: number
  fees_paid: number
  orders: number
  trades: number
  last_price?: number | null
  last_update?: number | null
}

export interface BotOrderRecord {
  id: string
  order_id?: string | null
  side: string
  order_type: string
  qty: number
  price?: number | null
  status: string
  filled_qty: number
  avg_fill_price?: number | null
  created_at: number
}

export interface BotFillRecord {
  id: string
  order_id?: string | null
  price: number
  qty: number
  fee: number
  timestamp: number
}

export interface BotLogRecord {
  id: string
  run_id?: string | null
  level: string
  message: string
  context: Record<string, unknown>
  created_at: number
}

export interface BotPositionActionResponse {
  order: BotOrderRecord
  fills: BotFillRecord[]
}

export const api = {
  tradingviewPreviewUrl(sourceUrl?: string | null): string | null {
    if (!sourceUrl) return null
    if (sourceUrl.includes('/v1/tradingview/preview?')) {
      const separator = sourceUrl.includes('?') ? '&' : '?'
      return toAbsoluteApiUrl(`${sourceUrl}${separator}v=${TRADINGVIEW_PREVIEW_CACHE_BUST}`)
    }
    return `${API_BASE_URL}/v1/tradingview/preview?url=${encodeURIComponent(sourceUrl)}&v=${TRADINGVIEW_PREVIEW_CACHE_BUST}`
  },

  async health(): Promise<void> {
    await preflightApiHealth()
  },

  async tradingviewCollectorHealth(options?: RequestOptions): Promise<void> {
    await preflightCollectorHealth(options)
  },

  async register(email: string, password: string, displayName?: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/register', {
      email,
      password,
      display_name: displayName,
    })
    return res.data
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/login', { email, password })
    return res.data
  },

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/refresh', { refresh_token: refreshToken })
    return res.data
  },

  async me(): Promise<MeResponse> {
    const res = await client.get<MeResponse>('/v1/auth/me')
    return res.data
  },

  async getProfile(): Promise<ProfileResponse> {
    const res = await client.get<ProfileResponse>('/v1/profile')
    return res.data
  },

  async updateProfile(payload: {
    display_name?: string | null
    locale?: string | null
    timezone?: string | null
    theme_id?: string | null
    settings?: Record<string, unknown>
  }): Promise<ProfileResponse> {
    const res = await client.patch<ProfileResponse>('/v1/profile', payload)
    return res.data
  },

  async listNotifications(limit = 50): Promise<NotificationsResponse> {
    const res = await client.get<NotificationsResponse>(`/v1/notifications?limit=${limit}`)
    return res.data
  },

  async getNotificationSettings(): Promise<NotificationSettingsResponse> {
    const res = await client.get<NotificationSettingsResponse>('/v1/notifications/settings')
    return res.data
  },

  async updateNotificationSettings(
    payload: NotificationSettingsUpdateRequest
  ): Promise<NotificationSettingsResponse> {
    const res = await client.put<NotificationSettingsResponse>(
      '/v1/notifications/settings',
      payload
    )
    return res.data
  },

  async markNotificationRead(id: string): Promise<{ unread_count: number }> {
    const res = await client.post<{ unread_count: number }>(`/v1/notifications/${id}/read`)
    return res.data
  },

  async markAllNotificationsRead(): Promise<{ unread_count: number }> {
    const res = await client.post<{ unread_count: number }>('/v1/notifications/read-all')
    return res.data
  },

  async sendTestTelegramNotification(): Promise<{ delivered: boolean }> {
    const res = await client.post<{ delivered: boolean }>('/v1/notifications/test-telegram')
    return res.data
  },

  async getTelegramSettings(): Promise<TelegramSettingsResponse> {
    const res = await client.get<TelegramSettingsResponse>('/v1/telegram/settings')
    return res.data
  },

  async updateTelegramSettings(payload: {
    bot_token?: string
  }): Promise<TelegramSettingsResponse> {
    const res = await client.put<TelegramSettingsResponse>('/v1/telegram/settings', payload)
    return res.data
  },

  async getSymbols(): Promise<SymbolsResponse> {
    const res = await client.get<SymbolsResponse>('/v1/symbols')
    return res.data
  },

  async getSymbolMarketStats(): Promise<SymbolMarketStatsResponse> {
    const res = await client.get<SymbolMarketStatsResponse>('/v1/symbols/market-stats')
    return res.data
  },

  async getTimeframes(): Promise<TimeframesResponse> {
    const res = await client.get<TimeframesResponse>('/v1/timeframes')
    return res.data
  },

  async compile(code: string, pineVersion?: string, options?: RequestOptions): Promise<CompileResponse> {
    const payload: { code: string; pine_version?: string } = { code }
    if (pineVersion) {
      payload.pine_version = pineVersion
    }
    const res = await client.post<CompileResponse>('/v1/compile', payload, {
      signal: options?.signal,
    })
    return res.data
  },

  async backtest(
    irId: string,
    symbol: string,
    timeframe: string,
    range?: { from: number; to: number },
    inputs?: Record<string, unknown>,
    engine?: 'cpu' | 'gpu' | 'auto',
    strategySettings?: Record<string, unknown>,
    bars?: BarData[],
    output?: { include_alerts?: boolean; include_logs?: boolean },
    options?: RequestOptions
  ): Promise<BacktestResponse> {
    const res = await client.post<BacktestResponse>('/v1/backtest', {
      ir_id: irId,
      symbol,
      timeframe,
      range,
      inputs,
      engine,
      strategy_settings: strategySettings,
      bars,
      output,
    }, {
      timeout: BACKTEST_TIMEOUT_MS,
      signal: options?.signal,
    })
    return res.data
  },

    async realtimeStart(request: {
      ir_id: string
      symbol: string
      timeframe: string
      range?: { from: number; to: number }
      history?: BarData[]
      history_limit?: number
      inputs?: Record<string, unknown>
      strategy_settings?: Record<string, unknown>
    }): Promise<RealtimeStartResponse> {
      const res = await client.post<RealtimeStartResponse>('/v1/realtime/start', request)
      return res.data
    },

  async realtimeUpdate(request: {
    session_id: string
    bar: BarData
    is_new_bar: boolean
    is_confirmed: boolean
    bid?: number
    ask?: number
    chart_left_visible_bar_time?: number
    chart_right_visible_bar_time?: number
    include_snapshot?: boolean
  }): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/update', request)
    return res.data
  },

  async realtimeTick(request: {
    session_id: string
    time: number
    price: number
    volume?: number
    bid?: number
    ask?: number
    is_confirmed?: boolean
    chart_left_visible_bar_time?: number
    chart_right_visible_bar_time?: number
    include_snapshot?: boolean
  }): Promise<RealtimeUpdateResponse> {
    const res = await client.post<RealtimeUpdateResponse>('/v1/realtime/tick', request)
    return res.data
  },

  async realtimeHistory(request: {
    session_id: string
    start_time?: number
    end_time?: number
    limit?: number
    history?: BarData[]
  }): Promise<RealtimeHistoryResponse> {
    const res = await client.post<RealtimeHistoryResponse>('/v1/realtime/history', request)
    return res.data
  },

  async realtimeStop(sessionId: string): Promise<void> {
    await client.post('/v1/realtime/stop', { session_id: sessionId })
  },

  async engineCompat(irId: string, engine: 'cpu' | 'gpu' | 'auto'): Promise<EngineCompatResponse> {
    const res = await client.post<EngineCompatResponse>('/v1/engine/compat', {
      ir_id: irId,
      engine,
    })
    return res.data
  },

  async getData(
    symbol: string,
    timeframe: string,
    startTime?: number,
    endTime?: number,
    limit = 1000,
    options?: RequestOptions
  ): Promise<DataResponse> {
    const params = new URLSearchParams()
    if (startTime) params.set('startTime', startTime.toString())
    if (endTime) params.set('endTime', endTime.toString())
    params.set('limit', limit.toString())

    const res = await client.get<DataResponse>(
      `/v1/data/${symbol}/${timeframe}?${params.toString()}`,
      {
        signal: options?.signal,
      }
    )
    return res.data
  },

  async getMarketTicks(
    symbol: string,
    startTime?: number,
    endTime?: number,
    limit?: number
  ): Promise<{ symbol: string; ticks: MarketTick[] }> {
    const params = new URLSearchParams()
    if (startTime) params.set('startTime', startTime.toString())
    if (endTime) params.set('endTime', endTime.toString())
    if (limit) params.set('limit', limit.toString())
    const res = await client.get<{ symbol: string; ticks: MarketTick[] }>(
      `/v1/market/ticks/${symbol}?${params.toString()}`
    )
    return res.data
  },

  async tradingviewSearch(request: {
    query?: string
    search_url?: string
    pages?: number
    limit?: number
    script_type?: 'strategy' | 'indicator' | 'library' | 'all'
    sort?: 'default' | 'recent'
  }): Promise<TradingViewSearchResponse> {
    const res = await client.post<TradingViewSearchResponse>('/v1/tradingview/search', request)
    return res.data
  },

  async tradingviewImport(request: {
    detail_url: string
    search_item?: Record<string, unknown>
  }): Promise<TradingViewImportResponse> {
    const res = await client.post<TradingViewImportResponse>('/v1/tradingview/import', request)
    return res.data
  },

  async tradingviewListImports(): Promise<TradingViewImportsResponse> {
    const res = await collectorClient.get<TradingViewImportsResponse>('/v1/tradingview/imports')
    return res.data
  },

  async tradingviewListImportUpdates(updatedAfterMs: number): Promise<TradingViewImportsResponse> {
    const res = await collectorClient.get<TradingViewImportsResponse>(
      '/v1/tradingview/imports/updates',
      {
        params: {
          updated_after_ms: updatedAfterMs,
        },
      },
    )
    return res.data
  },

  async tradingviewListIgnoredAttempts(): Promise<TradingViewIgnoredAttemptsResponse> {
    const res = await collectorClient.get<TradingViewIgnoredAttemptsResponse>(
      '/v1/tradingview/ignored'
    )
    return res.data
  },

  async tradingviewFetchImportArtifact(
    strategyId: string,
    kind: TradingViewImportArtifactKind
  ): Promise<{ blob: Blob; fileName: string | null; contentType: string | null }> {
    const res = await collectorClient.get(
      `/v1/tradingview/imports/${strategyId}/artifacts/${kind}`,
      { responseType: 'blob' }
    )
    const disposition = typeof res.headers['content-disposition'] === 'string'
      ? res.headers['content-disposition']
      : null
    const fileNameMatch = disposition?.match(/filename=\"?([^\";]+)\"?/)
    return {
      blob: res.data as Blob,
      fileName: fileNameMatch?.[1] ?? null,
      contentType: typeof res.headers['content-type'] === 'string' ? res.headers['content-type'] : null,
    }
  },

  async tradingviewCollectorStatus(updatedAfterMs?: number | null): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.get<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/status',
      updatedAfterMs && Number.isFinite(updatedAfterMs)
        ? {
            params: {
              updated_after_ms: updatedAfterMs,
            },
          }
        : undefined,
    )
    return res.data
  },

  async tradingviewCollectorServiceStatus(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.get<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/status'
    )
    return res.data
  },

  async tradingviewRunStatus(): Promise<TradingViewRunStatusResponse> {
    const res = await client.get<TradingViewRunStatusResponse>('/v1/tradingview/run/status')
    return res.data
  },

  async tradingviewStartRun(request: {
    strategy_id: string
    symbol?: string
    timeframe?: string
    allow_login?: boolean
    require_auth?: boolean
  }): Promise<TradingViewRunStatusResponse> {
    const res = await client.post<TradingViewRunStatusResponse>('/v1/tradingview/run/start', request)
    return res.data
  },

  async tradingviewStopRun(): Promise<TradingViewRunStatusResponse> {
    const res = await client.post<TradingViewRunStatusResponse>('/v1/tradingview/run/stop')
    return res.data
  },

  async tradingviewStartCollector(request: Partial<TradingViewCollectorConfig> = {}): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.post<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/start',
      request
    )
    return res.data
  },

  async tradingviewStartCollectorService(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.post<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/start'
    )
    return res.data
  },

  async tradingviewStopCollector(): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.post<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/stop'
    )
    return res.data
  },

  async tradingviewStopCollectorService(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.post<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/stop'
    )
    return res.data
  },

  async tradingviewRecheckImports(request: {
    scope?: 'all' | 'incorrect' | 'pending'
    limit?: number
  } = {}): Promise<TradingViewRecheckImportsResponse> {
    const res = await client.post<TradingViewRecheckImportsResponse>(
      '/v1/tradingview/imports/recheck',
      request
    )
    return res.data
  },

  async tradingviewListImportComments(strategyId: string): Promise<TradingViewCommentsResponse> {
    const res = await client.get<TradingViewCommentsResponse>(
      `/v1/tradingview/imports/${strategyId}/comments`
    )
    return res.data
  },

  // Saved scripts
  async listScripts(): Promise<ScriptSummaryResponse[]> {
    const res = await client.get<ScriptSummaryResponse[]>('/v1/scripts')
    return res.data
  },

  async getScript(id: string): Promise<ScriptResponse> {
    const res = await client.get<ScriptResponse>(`/v1/scripts/${id}`)
    return res.data
  },

  async saveScript(
    name: string,
    code: string,
    id?: string,
    options?: { kind?: string; is_public?: boolean; inputs_schema?: Record<string, unknown> }
  ): Promise<ScriptResponse> {
    const res = await client.post<ScriptResponse>('/v1/scripts', {
      id,
      name,
      code,
      kind: options?.kind,
      is_public: options?.is_public,
      inputs_schema: options?.inputs_schema,
    })
    return res.data
  },

  async listStrategies(): Promise<ScriptSummaryResponse[]> {
    return this.listScripts()
  },

  async getStrategy(id: string): Promise<ScriptResponse> {
    return this.getScript(id)
  },

  async saveStrategy(
    name: string,
    code: string,
    id?: string,
    options?: { kind?: string; is_public?: boolean; inputs_schema?: Record<string, unknown> }
  ): Promise<ScriptResponse> {
    return this.saveScript(name, code, id, options)
  },

  async getScriptCompileStatus(id: string): Promise<StrategyCompileStatus> {
    const res = await client.get<StrategyCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  async getStrategyCompileStatus(id: string): Promise<StrategyCompileStatus> {
    return this.getScriptCompileStatus(id)
  },

  async queueScriptCompile(id: string): Promise<StrategyCompileStatus> {
    const res = await client.post<StrategyCompileStatus>(`/v1/scripts/${id}/compile`)
    return res.data
  },

  async queueStrategyCompile(id: string): Promise<StrategyCompileStatus> {
    return this.queueScriptCompile(id)
  },

  scriptArtifactUrl(id: string, artifactId: string): string {
    return `${API_BASE_URL}/v1/scripts/${id}/artifacts/${artifactId}`
  },

  strategyArtifactUrl(id: string, artifactId: string): string {
    return this.scriptArtifactUrl(id, artifactId)
  },

  async deleteScript(id: string): Promise<void> {
    await client.delete(`/v1/scripts/${id}`)
  },

  async deleteStrategy(id: string): Promise<void> {
    await this.deleteScript(id)
  },

  // Grid Optimization
  async gridOptimize(request: GridOptimizeRequest): Promise<GridOptimizeResponse> {
    const res = await client.post<GridOptimizeResponse>('/v1/gpu/optimize', request)
    return res.data
  },

  async optimizerRun(request: OptimizerRunRequest): Promise<OptimizerRunResponse> {
    const res = await client.post<OptimizerRunResponse>('/v1/optimizer/run', request)
    return res.data
  },

  async optimizerListPresets(strategyId: string): Promise<OptimizerGridPresetListResponse> {
    const res = await client.get<OptimizerGridPresetListResponse>(
      `/v1/optimizer/presets?strategy_id=${encodeURIComponent(strategyId)}`
    )
    return res.data
  },

  async optimizerCreatePreset(request: {
    strategy_id: string
    name: string
    param_overrides: Record<string, OptimizerGridPresetParamOverride>
    scope: OptimizerGridPresetScope
  }): Promise<OptimizerGridPreset> {
    const res = await client.post<OptimizerGridPreset>('/v1/optimizer/presets', request)
    return res.data
  },

  async optimizerUpdatePreset(
    id: string,
    request: {
      name: string
      param_overrides: Record<string, OptimizerGridPresetParamOverride>
      scope: OptimizerGridPresetScope
    }
  ): Promise<OptimizerGridPreset> {
    const res = await client.patch<OptimizerGridPreset>(`/v1/optimizer/presets/${id}`, request)
    return res.data
  },

  async optimizerDeletePreset(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/presets/${id}`)
  },

  async optimizerListSchedules(): Promise<OptimizerScheduleListResponse> {
    const res = await client.get<OptimizerScheduleListResponse>('/v1/optimizer/schedules')
    return res.data
  },

  async optimizerCreateSchedule(request: OptimizerScheduleUpsertRequest): Promise<OptimizerSchedule> {
    const res = await client.post<OptimizerSchedule>('/v1/optimizer/schedules', request)
    return res.data
  },

  async optimizerUpdateSchedule(id: string, request: OptimizerScheduleUpsertRequest): Promise<OptimizerSchedule> {
    const res = await client.patch<OptimizerSchedule>(`/v1/optimizer/schedules/${id}`, request)
    return res.data
  },

  async optimizerDeleteSchedule(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/schedules/${id}`)
  },

  async optimizerRunScheduleNow(id: string): Promise<void> {
    await client.post(`/v1/optimizer/schedules/${id}/run`)
  },

  async optimizerList(limit = 50): Promise<OptimizerRunsResponse> {
    const res = await client.get<OptimizerRunsResponse>(`/v1/optimizer/runs?limit=${limit}`)
    return res.data
  },

  async optimizerGet(id: string): Promise<OptimizerRunDetailResponse> {
    const res = await client.get<OptimizerRunDetailResponse>(`/v1/optimizer/runs/${id}`)
    return res.data
  },

  async optimizerCancel(id: string): Promise<OptimizerRunSummary> {
    const res = await client.post<OptimizerRunSummary>(`/v1/optimizer/runs/${id}/cancel`)
    return res.data
  },

  async optimizerDelete(id: string): Promise<void> {
    await client.delete(`/v1/optimizer/runs/${id}`)
  },

  async optimizerRepeat(id: string, body: { name?: string } = {}): Promise<OptimizerRunResponse> {
    const res = await client.post<OptimizerRunResponse>(`/v1/optimizer/runs/${id}/repeat`, body)
    return res.data
  },

  async extractInputs(code: string): Promise<ExtractInputsResponse> {
    const res = await client.post<ExtractInputsResponse>('/v1/extract-inputs', { code })
    return res.data
  },

  async listBots(): Promise<BotResponse[]> {
    const res = await client.get<BotResponse[]>('/v1/bots')
    return res.data
  },

  async createBot(request: {
    strategy_id?: string | null
    symbol: string
    timeframe: string
    mode?: string
    config?: Record<string, unknown>
  }): Promise<BotResponse> {
    const res = await client.post<BotResponse>('/v1/bots', request)
    return res.data
  },

  async startBot(id: string): Promise<void> {
    await client.post(`/v1/bots/${id}/start`)
  },

  async stopBot(id: string): Promise<void> {
    await client.post(`/v1/bots/${id}/stop`)
  },

  async deleteBot(id: string): Promise<void> {
    await client.delete(`/v1/bots/${id}`)
  },

  async listBotOrders(id: string, limit = 100): Promise<BotOrderRecord[]> {
    const res = await client.get<BotOrderRecord[]>(`/v1/bots/${id}/orders?limit=${limit}`)
    return res.data
  },

  async listBotFills(id: string, limit = 100): Promise<BotFillRecord[]> {
    const res = await client.get<BotFillRecord[]>(`/v1/bots/${id}/fills?limit=${limit}`)
    return res.data
  },

  async listBotLogs(id: string, limit = 200, before?: number): Promise<BotLogRecord[]> {
    const params = new URLSearchParams()
    params.set('limit', limit.toString())
    if (before) params.set('before', before.toString())
    const res = await client.get<BotLogRecord[]>(`/v1/bots/${id}/logs?${params.toString()}`)
    return res.data
  },

  async cancelBotOrder(id: string, orderId: string): Promise<BotOrderRecord> {
    const res = await client.post<BotOrderRecord>(`/v1/bots/${id}/orders/${orderId}/cancel`)
    return res.data
  },

  async closeBotPosition(id: string): Promise<BotPositionActionResponse> {
    const res = await client.post<BotPositionActionResponse>(`/v1/bots/${id}/positions/close`)
    return res.data
  },

  // ─── AI ───────────────────────────────────────────────────────────────────

  async getAiSettings(): Promise<AiSettingsResponse> {
    const res = await client.get<AiSettingsResponse>('/v1/ai/settings')
    return res.data
  },

  async updateAiSettings(payload: { openrouter_token?: string; selected_model?: string }): Promise<AiSettingsResponse> {
    const res = await client.put<AiSettingsResponse>('/v1/ai/settings', payload)
    return res.data
  },

  async listAiModels(): Promise<{ data: { id: string; name: string; description?: string; context_length?: number }[] }> {
    const res = await client.get('/v1/ai/models')
    return res.data
  },

  async listConversations(): Promise<AiConversation[]> {
    const res = await client.get<{ conversations: AiConversation[] }>('/v1/ai/conversations')
    return res.data.conversations
  },

  async createConversation(title?: string): Promise<AiConversation> {
    const res = await client.post<AiConversation>('/v1/ai/conversations', { title: title ?? 'New conversation' })
    return res.data
  },

  async updateConversation(id: string, title: string): Promise<AiConversation> {
    const res = await client.patch<AiConversation>(`/v1/ai/conversations/${id}`, { title })
    return res.data
  },

  async deleteConversation(id: string): Promise<void> {
    await client.delete(`/v1/ai/conversations/${id}`)
  },

  async listMessages(conversationId: string): Promise<AiMessage[]> {
    const res = await client.get<{ messages: AiMessage[] }>(`/v1/ai/conversations/${conversationId}/messages`)
    return res.data.messages
  },

  async addMessage(conversationId: string, msg: {
    role: string
    content: string
    tool_calls?: unknown
    tool_call_id?: string
    name?: string
  }): Promise<AiMessage> {
    const res = await client.post<AiMessage>(`/v1/ai/conversations/${conversationId}/messages`, msg)
    return res.data
  },

  async aiChat(payload: {
    conversation_id: string
    messages: AiChatRequestMessage[]
    model: string
    tools?: unknown
  }): Promise<AiChatResponse> {
    const res = await client.post<AiChatResponse>('/v1/ai/chat', payload, { timeout: 120000 })
    return res.data
  },

  // ─── Sandbox ─────────────────────────────────────────────────────────────

  async runPython(code: string, timeoutSecs = 30): Promise<RunPythonResponse> {
    const res = await client.post<RunPythonResponse>('/v1/sandbox/run-python', {
      code,
      timeout_secs: timeoutSecs,
    }, { timeout: 90000 })
    return res.data
  },

  async webFetch(url: string): Promise<WebFetchResponse> {
    const res = await client.post<WebFetchResponse>('/v1/sandbox/web-fetch', { url }, { timeout: 20000 })
    return res.data
  },

  async webSearch(query: string, numResults = 5): Promise<WebSearchResponse> {
    const res = await client.post<WebSearchResponse>('/v1/sandbox/web-search', {
      query,
      num_results: numResults,
    }, { timeout: 15000 })
    return res.data
  },
}

export interface ExtractInputsResponse {
  inputs: InputSchemaItem[]
  is_strategy: boolean
}

export type OptimizerExecutionMode = 'cpu' | 'gpu_fast' | 'gpu_full_parity'

export type OptimizerRelativeRangeUnit = 'hour' | 'day' | 'week' | 'month'

export interface OptimizerRelativeRange {
  amount: number
  unit: OptimizerRelativeRangeUnit
}

export interface GridOptimizeRequest {
  script_id?: string
  code: string
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number }
  lookback?: OptimizerRelativeRange | null
  param_overrides?: Record<string, ParamRangeOverride>
  top_k?: number
  sort_by?: string
  execution_mode?: OptimizerExecutionMode
}

export type ParamRangeOverride = 
  | { min: number; max: number; step: number }
  | { options: unknown[] }

export type OptimizerGridPresetParamOverride =
  | { enabled: boolean; kind: 'numeric'; min: number; max: number; step: number }
  | { enabled: boolean; kind: 'select'; options: Array<string | number | boolean> }
  | { enabled: boolean; kind: 'readonly' }

export interface GridOptimizeResponse {
  total_configs: number
  execution_time_ms: number
  input_schema: InputSchemaItem[]
  results: GridResult[]
}

export interface OptimizerRunRequest extends GridOptimizeRequest {
  name?: string
}

export interface OptimizerRunResponse {
  run_id: string
  status: string
  queued_at: number
}

export interface OptimizerRunRequestSummary {
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number } | null
  lookback?: OptimizerRelativeRange | null
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
  param_count: number
}

export interface OptimizerRunResultSummary {
  symbol?: string | null
  timeframe?: string | null
  net_profit?: number | null
  total_return_pct?: number | null
  win_rate?: number | null
  max_drawdown_pct?: number | null
}

export interface OptimizerRunSummary {
  id: string
  name?: string | null
  trigger_source: 'manual' | 'scheduled' | string
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  request_summary?: OptimizerRunRequestSummary | null
  result_summary?: OptimizerRunResultSummary | null
  error?: string | null
  queue_position?: number | null
  eta_ms?: number | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  created_at: number
  queued_at: number
  started_at?: number | null
  finished_at?: number | null
}

export interface OptimizerRunsResponse {
  runs: OptimizerRunSummary[]
}

export interface OptimizerRunDetailResponse {
  id: string
  name?: string | null
  trigger_source: 'manual' | 'scheduled' | string
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  request: GridOptimizeRequest
  request_summary?: OptimizerRunRequestSummary | null
  result?: GridOptimizeResponse | null
  result_summary?: OptimizerRunResultSummary | null
  partial_results?: GridResult[] | null
  queue_position?: number | null
  eta_ms?: number | null
  total_configs?: number | null
  processed_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  created_at: number
  queued_at: number
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
}

export interface OptimizerGridPreset {
  id: string
  strategy_id: string
  name: string
  param_overrides: Record<string, OptimizerGridPresetParamOverride>
  scope: OptimizerGridPresetScope
  created_at: number
  updated_at: number
}

export interface OptimizerGridPresetListResponse {
  presets: OptimizerGridPreset[]
}

export interface OptimizerGridPresetScope {
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number } | null
  lookback?: OptimizerRelativeRange | null
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
}

export type OptimizerScheduleCadence =
  | { type: 'interval'; every_minutes: number }
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'weekly'; weekdays: number[]; hour: number; minute: number }

export interface OptimizerSchedule {
  id: string
  strategy_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
  request_summary: OptimizerRunRequestSummary
  next_run_at?: number | null
  last_run_at?: number | null
  last_error?: string | null
  created_at: number
  updated_at: number
}

export interface OptimizerScheduleListResponse {
  schedules: OptimizerSchedule[]
}

export interface OptimizerScheduleUpsertRequest {
  strategy_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
}

export interface InputSchemaItem {
  id: string
  title: string
  param_type: string
  input_kind?: string
  default_value: unknown
  min?: number
  max?: number
  step?: number
  options?: Array<string | number | boolean>
}

export interface GridResult {
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
  net_profit: number
  total_return_pct: number
  num_trades: number
  win_rate: number
  max_drawdown_pct: number
  sharpe_ratio: number
  profit_factor: number
}

// ─── Sandbox ──────────────────────────────────────────────────────────────────

export interface SandboxTableData {
  headers: string[]
  rows: unknown[][]
  title?: string
}

export interface RunPythonResponse {
  stdout: string
  stderr: string
  exit_code: number | null
  images: string[]
  tables: SandboxTableData[]
  error: string | null
}

export interface WebFetchResponse {
  content: string
  status: number
  content_type: string | null
  error: string | null
}

export interface WebSearchResult {
  title: string
  url: string
  snippet: string
}

export interface WebSearchResponse {
  results: WebSearchResult[]
  error: string | null
}

// ─── AI ───────────────────────────────────────────────────────────────────────

export interface AiSettingsResponse {
  openrouter_token?: string | null
  selected_model?: string | null
}

export interface AiConversation {
  id: string
  title: string
  created_at: number
  updated_at: number
}

export interface AiMessage {
  id: string
  role: 'user' | 'assistant' | 'tool' | 'system'
  content: string
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
  created_at: number
}

export interface AiChatRequestMessage {
  role: string
  content: string | null
  tool_calls?: unknown
  tool_call_id?: string
  name?: string
}

export interface AiChatResponse {
  message: AiMessage
  usage?: unknown
}
