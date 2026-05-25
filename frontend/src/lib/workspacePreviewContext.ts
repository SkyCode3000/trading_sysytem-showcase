import type { ScriptMetadata } from './apiTypes'
import type { BacktestResult, ChartViewRange, OhlcvBar, SavedScript } from '../store/appStore'
import type { AppState } from '../store/appStore.state'

export type WorkspacePreviewSource = 'studio' | 'sample'

export type WorkspacePreviewContext = {
  source: WorkspacePreviewSource
  label: string
  detail: string
  sampleData: Record<string, string>
  chartRenderPayload: Record<string, unknown> | null
  key: string
}

type PreviewState = Pick<
  AppState,
  | 'currentScript'
  | 'scriptMetadata'
  | 'symbol'
  | 'timeframe'
  | 'bars'
  | 'result'
  | 'chartViewRange'
  | 'plotStyles'
  | 'styleSettings'
>

const DELIVERY_NOTICE = 'Signal delivered, not trade executed.'

export const TELEGRAM_SAMPLE_PREVIEW_DATA: Record<string, string> = {
  bot_name: 'BTC Trend Bot',
  bot_status: 'running',
  symbol: 'BTCUSDT',
  timeframe: '15m',
  signal: 'LONG',
  strategy_name: 'Breakout v12',
  price: '68120.5',
  signal_time: '2026-05-25 10:40 UTC',
  mode: 'paper',
  confidence: '0.82',
  confidence_percent: '82.0%',
  notes: 'Momentum confirmed',
  signal_id: 'sig_01J',
  optimizer_status: 'completed',
  best_score: '1.42',
  run_id: 'opt_01J',
  delivery_notice: DELIVERY_NOTICE,
}

export function buildWorkspacePreviewContext(
  state: PreviewState,
  preferredSource: WorkspacePreviewSource,
  selectedScript: SavedScript | null = null,
): WorkspacePreviewContext {
  if (preferredSource === 'studio' && state.bars.length > 0) {
    return buildStudioPreviewContext(state, selectedScript)
  }
  return buildSamplePreviewContext()
}

function buildStudioPreviewContext(
  state: PreviewState,
  selectedScript: SavedScript | null,
): WorkspacePreviewContext {
  const latestBar = state.bars[state.bars.length - 1]
  const previousBar = state.bars[state.bars.length - 2] ?? latestBar
  const usesCurrentScript = !selectedScript || selectedScript.id === state.currentScript?.id
  const strategyName = strategyTitle(
    selectedScript ?? state.currentScript,
    usesCurrentScript ? state.scriptMetadata : null,
  )
  const signal = inferSignal(state.result, latestBar, previousBar)
  const signalTime = formatSignalTime(latestBar?.time)
  const runId = state.result?.runId ?? selectedScript?.id ?? state.currentScript?.id ?? 'studio_preview'
  const chartRenderPayload = buildStudioChartRenderPayload(state)
  const sampleData = {
    ...TELEGRAM_SAMPLE_PREVIEW_DATA,
    symbol: state.symbol || TELEGRAM_SAMPLE_PREVIEW_DATA.symbol,
    timeframe: state.timeframe || TELEGRAM_SAMPLE_PREVIEW_DATA.timeframe,
    signal,
    strategy_name: strategyName,
    price: formatPrice(latestBar?.close),
    signal_time: signalTime,
    mode: state.result?.engineUsed ?? 'studio',
    confidence: TELEGRAM_SAMPLE_PREVIEW_DATA.confidence,
    confidence_percent: TELEGRAM_SAMPLE_PREVIEW_DATA.confidence_percent,
    notes: studioNotes(state.result),
    signal_id: runId,
    run_id: runId,
    delivery_notice: DELIVERY_NOTICE,
  }

  return {
    source: 'studio',
    label: usesCurrentScript ? `Studio: ${strategyName}` : `Strategy: ${strategyName}`,
    detail: `${sampleData.symbol} / ${sampleData.timeframe} · ${state.bars.length} bars`,
    sampleData,
    chartRenderPayload,
    key: stablePreviewKey('studio', state, sampleData, chartRenderPayload, selectedScript),
  }
}

function buildSamplePreviewContext(): WorkspacePreviewContext {
  const chartRenderPayload = buildSampleChartRenderPayload(TELEGRAM_SAMPLE_PREVIEW_DATA)
  return {
    source: 'sample',
    label: 'Sample signal',
    detail: `${TELEGRAM_SAMPLE_PREVIEW_DATA.symbol} / ${TELEGRAM_SAMPLE_PREVIEW_DATA.timeframe}`,
    sampleData: TELEGRAM_SAMPLE_PREVIEW_DATA,
    chartRenderPayload,
    key: stablePreviewKey('sample', null, TELEGRAM_SAMPLE_PREVIEW_DATA, chartRenderPayload),
  }
}

function buildStudioChartRenderPayload(state: PreviewState): Record<string, unknown> | null {
  if (!state.bars.length) return null
  return {
    symbol: state.symbol,
    timeframe: state.timeframe,
    bars: state.bars,
    result: state.result,
    scriptMetadata: state.scriptMetadata,
    viewRange: state.chartViewRange ?? focusedTailRange(state.bars),
    plotStyles: state.plotStyles ?? null,
    styleSettings: state.styleSettings ?? null,
    showVolume: true,
    hideLabels: false,
    backgroundTopColor: '#101827',
    backgroundBottomColor: '#071018',
    gridColor: 'rgba(148, 163, 184, 0.16)',
    priceScaleMargins: {
      top: 0.08,
      bottom: 0.22,
    },
  }
}

export function buildSampleChartRenderPayload(sample: Record<string, string>): Record<string, unknown> {
  return {
    symbol: sample.symbol,
    timeframe: sample.timeframe,
    showVolume: true,
    hideLabels: false,
    backgroundTopColor: '#101827',
    backgroundBottomColor: '#071018',
    gridColor: 'rgba(148, 163, 184, 0.16)',
    bars: sampleSignalBars(),
    result: null,
    scriptMetadata: { overlay: true },
    viewRange: {
      fromIndex: 6,
      toIndex: 25,
      rightOffset: 2,
      barSpacing: 26,
    },
    priceScaleMargins: {
      top: 0.08,
      bottom: 0.22,
    },
  }
}

function focusedTailRange(bars: OhlcvBar[]): ChartViewRange | null {
  if (bars.length < 2) return null
  const toIndex = bars.length - 1
  const fromIndex = Math.max(0, toIndex - 80)
  return {
    from: bars[fromIndex].time,
    to: bars[toIndex].time,
    fromIndex,
    toIndex,
    rightOffset: 4,
  }
}

function sampleSignalBars(): OhlcvBar[] {
  return [
    [1710000000000, 67640, 67780, 67510, 67690, 1280],
    [1710000900000, 67690, 67820, 67580, 67760, 1320],
    [1710001800000, 67760, 67840, 67490, 67540, 1550],
    [1710002700000, 67540, 67620, 67290, 67330, 1840],
    [1710003600000, 67330, 67580, 67220, 67510, 1680],
    [1710004500000, 67510, 67690, 67380, 67420, 1420],
    [1710005400000, 67420, 67610, 67310, 67590, 1610],
    [1710006300000, 67590, 67920, 67520, 67880, 2120],
    [1710007200000, 67880, 68140, 67820, 68090, 2380],
    [1710008100000, 68090, 68240, 67940, 68020, 1960],
    [1710009000000, 68020, 68320, 67990, 68280, 2520],
    [1710009900000, 68280, 68460, 68130, 68340, 2190],
    [1710010800000, 68340, 68510, 68220, 68280, 2050],
    [1710011700000, 68280, 68660, 68230, 68590, 2780],
    [1710012600000, 68590, 68720, 68420, 68680, 2620],
    [1710013500000, 68680, 68890, 68580, 68740, 2410],
    [1710014400000, 68740, 68980, 68660, 68910, 2920],
    [1710015300000, 68910, 69060, 68720, 68800, 2330],
    [1710016200000, 68800, 69180, 68760, 69120, 3150],
    [1710017100000, 69120, 69290, 69010, 69220, 2860],
    [1710018000000, 69220, 69380, 69060, 69110, 2570],
    [1710018900000, 69110, 69430, 69090, 69370, 3010],
    [1710019800000, 69370, 69520, 69200, 69460, 2740],
    [1710020700000, 69460, 69640, 69360, 69570, 2960],
    [1710021600000, 69570, 69840, 69510, 69790, 3440],
    [1710022500000, 69790, 69920, 69660, 69830, 3180],
  ].map(([time, open, high, low, close, volume]) => ({
    time,
    open,
    high,
    low,
    close,
    volume,
  }))
}

function strategyTitle(currentScript: SavedScript | null, metadata: ScriptMetadata | null): string {
  return (
    metadata?.shorttitle?.trim() ||
    metadata?.title?.trim() ||
    currentScript?.name?.trim() ||
    TELEGRAM_SAMPLE_PREVIEW_DATA.strategy_name
  )
}

function inferSignal(result: BacktestResult | null, latestBar?: OhlcvBar, previousBar?: OhlcvBar) {
  const lastTrade = result?.trades?.[result.trades.length - 1]
  if (lastTrade?.direction) return lastTrade.direction.toUpperCase()
  if (latestBar && previousBar) return latestBar.close >= previousBar.close ? 'LONG' : 'SHORT'
  return TELEGRAM_SAMPLE_PREVIEW_DATA.signal
}

function formatSignalTime(value?: number) {
  if (!value) return TELEGRAM_SAMPLE_PREVIEW_DATA.signal_time
  const ms = Math.abs(value) < 1_000_000_000_000 ? value * 1000 : value
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC')
}

function formatPrice(value?: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return TELEGRAM_SAMPLE_PREVIEW_DATA.price
  return value.toLocaleString('en-US', {
    maximumFractionDigits: value >= 100 ? 2 : 6,
    useGrouping: false,
  })
}

function studioNotes(result: BacktestResult | null) {
  if (!result?.metrics) return 'Preview from current Studio chart'
  return `Trades: ${result.metrics.totalTrades}, win rate: ${result.metrics.winRate.toFixed(1)}%`
}

function stablePreviewKey(
  source: WorkspacePreviewSource,
  state: PreviewState | null,
  sampleData: Record<string, string>,
  chartRenderPayload: Record<string, unknown> | null,
  selectedScript: SavedScript | null = null,
) {
  return JSON.stringify({
    source,
    script: selectedScript?.id ?? state?.currentScript?.id ?? null,
    symbol: sampleData.symbol,
    timeframe: sampleData.timeframe,
    bars: state?.bars.length ?? 0,
    lastBar: state?.bars[state.bars.length - 1]?.time ?? null,
    result: state?.result?.runId ?? null,
    range: state?.chartViewRange ?? null,
    chart: chartRenderPayload ? 'ready' : 'sample',
  })
}
