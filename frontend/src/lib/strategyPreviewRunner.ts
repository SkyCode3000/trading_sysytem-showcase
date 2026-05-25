import { api } from './api'
import { HISTORY_LIMIT } from './backtestRunnerHistory'
import { buildBacktestResult } from './backtestRunnerResponse'
import { detectPineVersion } from './pineVersion'
import { loadScript, toScriptListItem } from './scriptCatalog'
import type { BacktestResult, ChartViewRange, OhlcvBar, SavedScript } from '../store/appStore'
import type { AppState } from '../store/appStore.state'

export type StrategyPreviewRunState = Pick<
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

export type StrategyPreviewRunRequest = {
  scriptId: string
  symbol: string
  timeframe: string
  historyLimit?: number
  signal?: AbortSignal
}

export async function runStrategyPreview(
  request: StrategyPreviewRunRequest,
): Promise<StrategyPreviewRunState> {
  const script = await loadScript(request.scriptId)
  const code = script.code
  const pineVersion = detectPineVersion(code)
  const compile = await api.compile(code, pineVersion, { signal: request.signal })
  const bars = await loadPreviewBars(request.symbol, request.timeframe, request.historyLimit, request.signal)
  const range = bars.length
    ? {
        from: bars[0].time,
        to: bars[bars.length - 1].time,
      }
    : undefined
  const defaults = Object.fromEntries((compile.inputs_schema ?? []).map((input) => [input.id, input.default]))
  const backtest = await api.backtest(
    compile.ir_id,
    request.symbol,
    request.timeframe,
    range,
    defaults,
    'cpu',
    undefined,
    undefined,
    { include_alerts: false, include_logs: false },
    { signal: request.signal },
  )
  const result: BacktestResult = buildBacktestResult({
    response: backtest,
    previousResult: null,
    sourceBarIndexOffset: 0,
    barsContextLength: bars.length,
  })

  return {
    currentScript: toScriptListItem(script) satisfies SavedScript,
    scriptMetadata: compile.script_metadata ?? null,
    symbol: request.symbol,
    timeframe: request.timeframe,
    bars,
    result,
    chartViewRange: focusedTailRange(bars),
    plotStyles: null,
    styleSettings: null,
  }
}

async function loadPreviewBars(
  symbol: string,
  timeframe: string,
  historyLimit = HISTORY_LIMIT,
  signal?: AbortSignal,
): Promise<OhlcvBar[]> {
  const response = await api.getData(symbol, timeframe, undefined, undefined, historyLimit, { signal })
  return (response.bars ?? []).slice().sort((a, b) => a.time - b.time)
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
