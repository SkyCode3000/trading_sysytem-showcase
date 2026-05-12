import type { Diagnostic } from '../../lib/apiTypes'
import type { BacktestResult } from '../../store/appStore'
import { buildSetCodeToolResult } from './aiContextPacking'

type CodeToolAction = 'set_code' | 'set_code_patch'
export type AiCodeValidationVerdict =
  | 'compile_failed'
  | 'backtest_failed'
  | 'no_candidate_metrics'
  | 'validated_no_baseline'
  | 'rejected_zero_trades'
  | 'mixed_trade_count_collapse'
  | 'improved'
  | 'worse'
  | 'mixed'

type CompactMetrics = {
  net_profit: number
  return_percent: number
  profit_factor: number | null
  win_rate: number
  trades: number
  max_drawdown_percent: number
  sharpe: number | null
}

type MetricDelta = {
  net_profit: number
  return_percent: number
  profit_factor: number | null
  win_rate: number
  trades: number
  max_drawdown_percent: number
  sharpe: number | null
}

export type AiCodeValidationReportInput = {
  action: CodeToolAction
  code: string
  codeAppliedToEditor?: boolean
  baselineResult: BacktestResult | null
  candidateResult: BacktestResult | null
  diagnostics: Diagnostic[]
  patch?: unknown
  revertReason?: string
  revertedToPreviousCode?: boolean
  symbol: string
  timeframe: string
  validationOk: boolean
}

const roundMetric = (value: unknown, digits = 4) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

const compactDiagnostics = (diagnostics: Diagnostic[]) =>
  diagnostics
    .filter((diagnostic) => diagnostic.severity === 'error' || diagnostic.severity === 'warn' || diagnostic.severity === 'warning')
    .slice(0, 6)
    .map((diagnostic) => ({
      severity: diagnostic.severity,
      line: diagnostic.line,
      col: diagnostic.col,
      message: diagnostic.message.slice(0, 240),
    }))

export const compactBacktestMetrics = (result: BacktestResult | null): CompactMetrics | null => {
  const metrics = result?.metrics
  if (!metrics) return null

  return {
    net_profit: roundMetric(metrics.netProfit) ?? 0,
    return_percent: roundMetric(metrics.netProfitPercent) ?? 0,
    profit_factor: roundMetric(metrics.profitFactor),
    win_rate: roundMetric(metrics.winRate) ?? 0,
    trades: metrics.totalTrades,
    max_drawdown_percent: roundMetric(metrics.maxDrawdownPercent) ?? 0,
    sharpe: roundMetric(metrics.sharpeRatio),
  }
}

const metricDelta = (baseline: CompactMetrics | null, candidate: CompactMetrics | null): MetricDelta | null => {
  if (!baseline || !candidate) return null

  return {
    net_profit: roundMetric(candidate.net_profit - baseline.net_profit) ?? 0,
    return_percent: roundMetric(candidate.return_percent - baseline.return_percent) ?? 0,
    profit_factor:
      baseline.profit_factor === null || candidate.profit_factor === null
        ? null
        : roundMetric(candidate.profit_factor - baseline.profit_factor),
    win_rate: roundMetric(candidate.win_rate - baseline.win_rate) ?? 0,
    trades: candidate.trades - baseline.trades,
    max_drawdown_percent: roundMetric(candidate.max_drawdown_percent - baseline.max_drawdown_percent) ?? 0,
    sharpe:
      baseline.sharpe === null || candidate.sharpe === null
        ? null
        : roundMetric(candidate.sharpe - baseline.sharpe),
  }
}

const validationVerdict = (
  validationOk: boolean,
  diagnostics: Diagnostic[],
  baseline: CompactMetrics | null,
  candidate: CompactMetrics | null,
  delta: MetricDelta | null
): AiCodeValidationVerdict => {
  if (!validationOk) {
    return compactDiagnostics(diagnostics).some((diagnostic) => diagnostic.severity === 'error')
      ? 'compile_failed'
      : 'backtest_failed'
  }
  if (!candidate) return 'no_candidate_metrics'
  if (!baseline || !delta) return 'validated_no_baseline'
  if (candidate.trades <= 0) return 'rejected_zero_trades'
  if (baseline.trades > 0 && candidate.trades < baseline.trades * 0.5) return 'mixed_trade_count_collapse'
  if (delta.profit_factor !== null && delta.profit_factor > 0 && delta.max_drawdown_percent <= 0) return 'improved'
  if (delta.return_percent > 0 && delta.max_drawdown_percent <= 0) return 'improved'
  if ((delta.profit_factor !== null && delta.profit_factor < 0) || delta.return_percent < 0) return 'worse'
  return 'mixed'
}

export const shouldRevertAiCodeChange = (verdict: string | null | undefined) =>
  verdict === 'worse' || verdict === 'rejected_zero_trades' || verdict === 'mixed_trade_count_collapse'

export function buildAiCodeValidationToolResult({
  action,
  code,
  codeAppliedToEditor = true,
  baselineResult,
  candidateResult,
  diagnostics,
  patch,
  revertReason,
  revertedToPreviousCode = false,
  symbol,
  timeframe,
  validationOk,
}: AiCodeValidationReportInput) {
  const codeDescriptor = JSON.parse(buildSetCodeToolResult(code)) as Record<string, unknown>
  const baseline = compactBacktestMetrics(baselineResult)
  const candidate = compactBacktestMetrics(candidateResult)
  const delta = metricDelta(baseline, candidate)
  const compactedDiagnostics = compactDiagnostics(diagnostics)
  const verdict = validationVerdict(validationOk, diagnostics, baseline, candidate, delta)
  const repairRequired = verdict === 'compile_failed' || verdict === 'backtest_failed'
  const status = repairRequired ? 'needs_repair' : revertedToPreviousCode ? 'reverted' : 'ok'

  return JSON.stringify({
    action,
    code_applied_to_editor: codeAppliedToEditor,
    reverted_to_previous_code: revertedToPreviousCode,
    revert_reason: revertReason,
    ...codeDescriptor,
    status,
    patch,
    validation: {
      status: repairRequired ? verdict : 'passed',
      verdict,
      repair_required: repairRequired,
      symbol,
      timeframe,
      baseline,
      candidate,
      delta,
      diagnostics: compactedDiagnostics,
      next_action: repairRequired
        ? 'Fix the diagnostics with set_code_patch, then rely on the automatic validation result again.'
        : revertedToPreviousCode
          ? 'The candidate was automatically reverted because validation rejected it. Do not repeat the same patch; inspect the current code and propose a smaller safer change.'
        : 'Summarize the before/after result. Do not claim improvement if verdict is worse or mixed.',
    },
  })
}
