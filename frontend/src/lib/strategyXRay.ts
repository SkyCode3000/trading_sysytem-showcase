import type { BacktestResult, Trade } from '../store/appStore.types'

export type StrategyXRayTone = 'good' | 'neutral' | 'warning' | 'danger'

export interface StrategyXRayMetric {
  label: string
  value: string
  tone: StrategyXRayTone
}

export interface StrategyXRayAxis {
  id: string
  label: string
  score: number
  tone: StrategyXRayTone
  detail: string
}

export interface StrategyXRayFinding {
  id: string
  tone: StrategyXRayTone
  title: string
  detail: string
  action?: string
}

export interface StrategyXRayHighlight {
  id: string
  tone: StrategyXRayTone
  label: string
  detail: string
  barIndex?: number
  absoluteBarIndex?: number
  time?: number
}

export interface StrategyXRaySnapshot {
  id: string
  sourceKey: string
  symbol: string
  timeframe: string
  score: number
  verdict: string
  summary: string
  metrics: StrategyXRayMetric[]
  axes: StrategyXRayAxis[]
  findings: StrategyXRayFinding[]
  highlights: StrategyXRayHighlight[]
  createdAt: number
}

type BuildStrategyXRayArgs = {
  code: string
  result: BacktestResult | null
  symbol: string
  timeframe: string
}

const clampScore = (value: number) => Math.max(0, Math.min(100, Math.round(value)))

const toneFromScore = (score: number): StrategyXRayTone => {
  if (score >= 75) return 'good'
  if (score >= 55) return 'neutral'
  if (score >= 35) return 'warning'
  return 'danger'
}

const formatNumber = (value: number | undefined, digits = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'n/a'
  return value.toFixed(digits)
}

const formatPercent = (value: number | undefined, digits = 2) => `${formatNumber(value, digits)}%`

const countMatches = (source: string, pattern: RegExp) => source.match(pattern)?.length ?? 0

const hasPattern = (source: string, pattern: RegExp) => pattern.test(source)

const isClosedTrade = (trade: Trade) =>
  Number.isFinite(trade.exitBar) &&
  Number.isFinite(trade.exitTime) &&
  Number.isFinite(trade.exitPrice)

const hashText = (value: string) => {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

const formatKeyNumber = (value: number | undefined) => (
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(4) : 'n'
)

export const buildStrategyXRaySourceKey = ({
  code,
  result,
  symbol,
  timeframe,
}: BuildStrategyXRayArgs) => {
  const metrics = result?.metrics
  const metricKey = metrics
    ? [
        metrics.netProfit,
        metrics.netProfitPercent,
        metrics.profitFactor,
        metrics.winRate,
        metrics.totalTrades,
        metrics.maxDrawdownPercent,
      ].map(formatKeyNumber).join(',')
    : 'no-metrics'

  return [
    symbol,
    timeframe,
    result?.runHash || result?.runId || 'no-run',
    result?.trades?.length ?? 0,
    metricKey,
    hashText(code),
  ].join('|')
}

const scoreMarketFit = (result: BacktestResult | null) => {
  const metrics = result?.metrics
  if (!metrics) return 45
  let score = 50
  if (metrics.profitFactor >= 1.5) score += 20
  else if (metrics.profitFactor >= 1.1) score += 10
  else if (metrics.profitFactor > 0 && metrics.profitFactor < 1) score -= 18

  if (metrics.netProfitPercent > 0) score += 12
  else if (metrics.netProfitPercent < 0) score -= 12

  if (metrics.totalTrades >= 80) score += 10
  else if (metrics.totalTrades >= 25) score += 4
  else if (metrics.totalTrades > 0) score -= 10

  if (metrics.maxDrawdownPercent > 25) score -= 18
  else if (metrics.maxDrawdownPercent > 12) score -= 8

  return clampScore(score)
}

const scoreExitLogic = (code: string) => {
  let score = 35
  const exitCount = countMatches(code, /\bstrategy\.(exit|close|close_all)\s*\(/gi)
  const hasStop = hasPattern(code, /\bstop\s*=|\bstop[_a-z]*loss|stoploss|atr|trail/gi)
  const hasLimit = hasPattern(code, /\blimit\s*=|take[_a-z]*profit|takeprofit|\btp\b/gi)
  const hasTrailing = hasPattern(code, /trail|trailing/gi)

  if (exitCount > 0) score += 25
  if (hasStop) score += 16
  if (hasLimit) score += 14
  if (hasTrailing) score += 8
  if (exitCount === 0) score -= 18

  return clampScore(score)
}

const scoreRiskModel = (code: string, result: BacktestResult | null) => {
  let score = 42
  if (hasPattern(code, /strategy\.equity|risk[_\s-]*per|risk_per|position_size|qty\s*=|default_qty/gi)) {
    score += 22
  }
  if (hasPattern(code, /commission|slippage|strategy\.commission/gi)) score += 10
  if (hasPattern(code, /\bstop\s*=|\bstop[_a-z]*loss|stoploss|atr|trail/gi)) score += 14
  if ((result?.metrics?.maxDrawdownPercent ?? 0) > 20) score -= 15
  return clampScore(score)
}

const scoreRepaintSafety = (code: string) => {
  let score = 82
  if (hasPattern(code, /lookahead\s*=\s*barmerge\.lookahead_on|barmerge\.lookahead_on/gi)) score -= 42
  if (hasPattern(code, /\[[ \t]*-\d+[ \t]*\]/g)) score -= 34
  if (hasPattern(code, /request\.security\s*\(/gi)) score -= 12
  if (hasPattern(code, /ta\.pivot(high|low)\s*\(/gi)) score -= 10
  if (hasPattern(code, /barstate\.isconfirmed/gi)) score += 8
  return clampScore(score)
}

const scoreOverfitRisk = (code: string, result: BacktestResult | null) => {
  const inputCount = countMatches(code, /\binput\./gi)
  const trades = result?.metrics?.totalTrades ?? 0
  let score = 74
  if (inputCount > 12) score -= 18
  else if (inputCount > 7) score -= 8
  if (trades > 0 && trades < 25) score -= 18
  if (trades > 0 && inputCount > 0 && trades / inputCount < 4) score -= 16
  if ((result?.metrics?.profitFactor ?? 0) > 2.5 && trades < 40) score -= 12
  return clampScore(score)
}

const scoreEntryLogic = (code: string, result: BacktestResult | null) => {
  let score = 48
  const entries = countMatches(code, /\bstrategy\.entry\s*\(/gi)
  const conditions = countMatches(code, /\bif\s+|=>|\band\b|\bor\b/gi)
  if (entries > 0) score += 20
  if (conditions > 6) score += 8
  if (hasPattern(code, /ta\.(ema|sma|rsi|atr|supertrend|crossover|crossunder)/gi)) score += 10
  if ((result?.metrics?.winRate ?? 0) >= 50) score += 8
  if ((result?.metrics?.totalTrades ?? 0) > 0 && (result?.metrics?.winRate ?? 0) < 35) score -= 10
  return clampScore(score)
}

const buildMetrics = (result: BacktestResult | null): StrategyXRayMetric[] => {
  const metrics = result?.metrics
  if (!metrics) {
    return [
      { label: 'Backtest', value: 'not loaded', tone: 'warning' },
      { label: 'Trades', value: 'n/a', tone: 'neutral' },
      { label: 'PF', value: 'n/a', tone: 'neutral' },
    ]
  }

  return [
    {
      label: 'PF',
      value: formatNumber(metrics.profitFactor, 2),
      tone: metrics.profitFactor >= 1.2 ? 'good' : metrics.profitFactor >= 1 ? 'neutral' : 'danger',
    },
    {
      label: 'Return',
      value: formatPercent(metrics.netProfitPercent, 2),
      tone: metrics.netProfitPercent > 0 ? 'good' : metrics.netProfitPercent < 0 ? 'danger' : 'neutral',
    },
    {
      label: 'Trades',
      value: String(metrics.totalTrades),
      tone: metrics.totalTrades >= 40 ? 'good' : metrics.totalTrades >= 15 ? 'neutral' : 'warning',
    },
    {
      label: 'Max DD',
      value: formatPercent(metrics.maxDrawdownPercent, 2),
      tone: metrics.maxDrawdownPercent <= 10 ? 'good' : metrics.maxDrawdownPercent <= 20 ? 'warning' : 'danger',
    },
  ]
}

const finding = (
  id: string,
  tone: StrategyXRayTone,
  title: string,
  detail: string,
  action?: string,
): StrategyXRayFinding => ({ id, tone, title, detail, action })

const buildFindings = (
  code: string,
  result: BacktestResult | null,
  axes: StrategyXRayAxis[],
): StrategyXRayFinding[] => {
  const findings: StrategyXRayFinding[] = []
  const metrics = result?.metrics

  if (hasPattern(code, /lookahead\s*=\s*barmerge\.lookahead_on|barmerge\.lookahead_on|\[[ \t]*-\d+[ \t]*\]/gi)) {
    findings.push(finding(
      'lookahead-risk',
      'danger',
      'Lookahead / future-data risk',
      'Code contains a pattern that can read future bars or enable lookahead. This is the first thing to remove before trusting the report.',
      'Audit request.security lookahead settings and any negative history references.',
    ))
  } else {
    findings.push(finding(
      'lookahead-clear',
      'good',
      'No obvious future-data pattern',
      'The quick scan did not find barmerge.lookahead_on or negative history references.',
    ))
  }

  if (!hasPattern(code, /\bstrategy\.(exit|close|close_all)\s*\(/gi)) {
    findings.push(finding(
      'missing-exit',
      'danger',
      'Exit mechanics look incomplete',
      'The source does not show an explicit strategy.exit/close block. A strategy can enter correctly and still fail if exits are implicit or missing.',
      'Add stop/target logic and validate before/after metrics.',
    ))
  } else if (!hasPattern(code, /\bstop\s*=|\blimit\s*=|trail|trailing/gi)) {
    findings.push(finding(
      'weak-exit',
      'warning',
      'Exit block is present but may be weak',
      'The code exits trades, but the quick scan did not see clear stop, target, or trailing protection.',
      'Test ATR stop, time stop, or adaptive take-profit.',
    ))
  }

  if (!hasPattern(code, /strategy\.equity|risk[_\s-]*per|risk_per|position_size|qty\s*=|default_qty/gi)) {
    findings.push(finding(
      'risk-sizing',
      'warning',
      'Position sizing is not explicit',
      'Risk per trade is hard to audit when sizing is left implicit. This makes comparisons across symbols and timeframes noisier.',
      'Add a visible risk model or fixed sizing baseline for scans.',
    ))
  }

  if (hasPattern(code, /ta\.pivot(high|low)\s*\(/gi) && !hasPattern(code, /barstate\.isconfirmed/gi)) {
    findings.push(finding(
      'pivot-confirmation',
      'warning',
      'Pivot logic needs confirmation discipline',
      'Pivot functions are delayed by design. Without clear confirmation handling, signals can look better or worse than live behavior.',
      'Explain pivot delay in the strategy or gate entries on confirmed bars.',
    ))
  }

  if (metrics) {
    if (metrics.profitFactor < 1) {
      findings.push(finding(
        'pf-low',
        'danger',
        'Current market fit is weak',
        `Profit factor is ${formatNumber(metrics.profitFactor, 2)}, so losses currently outweigh profitable execution on this chart.`,
        'Run a small market-fit scan before adding more filters.',
      ))
    }
    if (metrics.totalTrades > 0 && metrics.totalTrades < 20) {
      findings.push(finding(
        'sample-small',
        'warning',
        'Trade sample is small',
        `${metrics.totalTrades} trades is useful for a demo, but not enough to trust optimization choices.`,
        'Validate on more history or adjacent timeframes.',
      ))
    }
  } else {
    findings.push(finding(
      'no-backtest',
      'warning',
      'No compiled report is loaded',
      'X-Ray can inspect code structure, but quality judgment is limited without current backtest metrics.',
      'Compile and run once, then open X-Ray again.',
    ))
  }

  const weakestAxis = axes.reduce((weakest, axis) => (axis.score < weakest.score ? axis : weakest), axes[0])
  if (weakestAxis && weakestAxis.score < 45) {
    findings.push(finding(
      `axis-${weakestAxis.id}`,
      weakestAxis.tone,
      `${weakestAxis.label} is the weakest area`,
      weakestAxis.detail,
      'Start here before broad parameter optimization.',
    ))
  }

  return findings.slice(0, 6)
}

const buildHighlights = (result: BacktestResult | null, axes: StrategyXRayAxis[]): StrategyXRayHighlight[] => {
  const highlights: StrategyXRayHighlight[] = []
  const trades = result?.trades ?? []
  const closedTrades = trades.filter(isClosedTrade)
  const openTrades = trades.filter((trade) => !isClosedTrade(trade))
  const losingTrades = [...closedTrades]
    .filter((trade) => Number.isFinite(trade.pnl) && trade.pnl < 0)
    .sort((a, b) => a.pnl - b.pnl)
    .slice(0, 3)

  losingTrades.forEach((trade, index) => {
    highlights.push({
      id: `loss-${trade.id || index}`,
      tone: index === 0 ? 'danger' : 'warning',
      label: index === 0 ? 'Worst loss' : 'Loss zone',
      detail: `${trade.direction || 'Trade'} closed at ${formatNumber(trade.exitPrice, 4)} with P&L ${formatNumber(trade.pnl, 2)}.`,
      barIndex: Number.isFinite(trade.exitBar) ? trade.exitBar : undefined,
      time: Number.isFinite(trade.exitTime) ? trade.exitTime : undefined,
    })
  })

  if (highlights.length === 0 && closedTrades.length > 0) {
    const sample = closedTrades[closedTrades.length - 1] as Trade
    highlights.push({
      id: `latest-${sample.id || 'trade'}`,
      tone: 'neutral',
      label: 'Latest trade',
      detail: `${sample.direction || 'Trade'} closed at ${formatNumber(sample.exitPrice, 4)}.`,
      barIndex: Number.isFinite(sample.exitBar) ? sample.exitBar : undefined,
      time: Number.isFinite(sample.exitTime) ? sample.exitTime : undefined,
    })
  }

  if (highlights.length === 0 && openTrades.length > 0) {
    const sample = openTrades[openTrades.length - 1] as Trade
    highlights.push({
      id: `open-${sample.id || 'trade'}`,
      tone: 'neutral',
      label: 'Open trade',
      detail: `${sample.direction || 'Trade'} opened at ${formatNumber(sample.entryPrice, 4)}.`,
      barIndex: Number.isFinite(sample.entryBar) ? sample.entryBar : undefined,
      time: Number.isFinite(sample.entryTime) ? sample.entryTime : undefined,
    })
  }

  const weakAxes = axes
    .filter((axis) => axis.score < 55)
    .sort((a, b) => a.score - b.score)
    .slice(0, 2)
  weakAxes.forEach((axis) => {
    highlights.push({
      id: `axis-${axis.id}`,
      tone: axis.tone,
      label: axis.label,
      detail: axis.detail,
    })
  })

  return highlights.slice(0, 5)
}

export const buildStrategyXRaySnapshot = ({
  code,
  result,
  symbol,
  timeframe,
}: BuildStrategyXRayArgs): StrategyXRaySnapshot => {
  const sourceKey = buildStrategyXRaySourceKey({ code, result, symbol, timeframe })
  const createdAt = Date.now()
  const axes: StrategyXRayAxis[] = [
    {
      id: 'entry',
      label: 'Entry logic',
      score: scoreEntryLogic(code, result),
      tone: 'neutral',
      detail: 'Checks if entries are explicit, conditional, and supported by common market signals.',
    },
    {
      id: 'exit',
      label: 'Exit logic',
      score: scoreExitLogic(code),
      tone: 'neutral',
      detail: 'Looks for explicit exits, stop/target handling, and adaptive protection.',
    },
    {
      id: 'risk',
      label: 'Risk model',
      score: scoreRiskModel(code, result),
      tone: 'neutral',
      detail: 'Rates whether sizing, stops, commissions, and drawdown are visible enough to audit.',
    },
    {
      id: 'repaint',
      label: 'Repaint safety',
      score: scoreRepaintSafety(code),
      tone: 'neutral',
      detail: 'Flags future-data, request.security, pivot, and confirmation-risk patterns.',
    },
    {
      id: 'overfit',
      label: 'Overfit risk',
      score: scoreOverfitRisk(code, result),
      tone: 'neutral',
      detail: 'Compares parameter surface size with the available trade sample.',
    },
    {
      id: 'fit',
      label: 'Market fit',
      score: scoreMarketFit(result),
      tone: 'neutral',
      detail: 'Summarizes whether the current symbol/timeframe report supports this strategy.',
    },
  ].map((axis) => ({
    ...axis,
    tone: toneFromScore(axis.score),
  }))

  const score = clampScore(axes.reduce((sum, axis) => sum + axis.score, 0) / axes.length)
  const verdict =
    score >= 75
      ? 'Strong candidate'
      : score >= 55
        ? 'Needs validation'
        : score >= 35
          ? 'High-risk setup'
          : 'Do not trust yet'
  const weakest = axes.reduce((current, axis) => (axis.score < current.score ? axis : current), axes[0])
  const summary =
    score >= 75
      ? 'The strategy has a coherent structure. Validate across more markets before optimizing heavily.'
      : `Main pressure point: ${weakest.label.toLowerCase()}. Fix this before broad scans or larger parameter grids.`

  return {
    id: `xray-${hashText(sourceKey)}`,
    sourceKey,
    symbol,
    timeframe,
    score,
    verdict,
    summary,
    metrics: buildMetrics(result),
    axes,
    findings: buildFindings(code, result, axes),
    highlights: buildHighlights(result, axes),
    createdAt,
  }
}

export const parseStrategyXRayCommand = (text: string) => {
  const normalized = text.trim().toLowerCase()
  if (!normalized) return false
  return /^\/?(?:strategy[-_\s]?)?x[-_\s]?ray$/.test(normalized) ||
    /^\/?xray\s+strategy$/.test(normalized)
}
