import type { StrategyHubTone } from './strategyHubModel'

export const radarToneForStatus = (status?: string | null): StrategyHubTone => {
  if (status === 'running') return 'running'
  if (status === 'observing' || status === 'scheduled') return 'good'
  if (status === 'error') return 'bad'
  if (status === 'paused' || status === 'missing') return 'warn'
  return 'neutral'
}

export const formatRadarTiming = (value?: number | null, nowMs = Date.now()) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const diffMs = value - nowMs
  const absMs = Math.abs(diffMs)
  const suffix = diffMs < 0 ? ' ago' : ''
  const prefix = diffMs >= 0 ? 'in ' : ''
  if (absMs < 60_000) return diffMs >= 0 ? 'soon' : 'now'
  if (absMs < 3_600_000) return `${prefix}${Math.max(1, Math.round(absMs / 60_000))}m${suffix}`
  if (absMs < 86_400_000) return `${prefix}${Math.round(absMs / 3_600_000)}h${suffix}`
  return `${prefix}${Math.round(absMs / 86_400_000)}d${suffix}`
}

export const formatOpportunityMetric = (value: number, metric: string) => {
  const label = metricLabel(metric)
  if (!Number.isFinite(value)) return `${label} -`
  if (metric === 'win_rate') {
    return `${label} ${(value > 1 ? value : value * 100).toFixed(1)}%`
  }
  if (metric === 'total_return' || metric === 'total_return_pct') {
    return `${label} ${value.toFixed(1)}%`
  }
  if (metric === 'min_drawdown') {
    return `${label} ${Math.abs(value).toFixed(1)}%`
  }
  return `${label} ${value.toFixed(2)}`
}

const metricLabel = (metric: string) => {
  switch (metric) {
    case 'sharpe':
      return 'Sharpe'
    case 'profit_factor':
      return 'PF'
    case 'win_rate':
      return 'Win'
    case 'min_drawdown':
      return 'Drawdown'
    case 'total_return':
    case 'total_return_pct':
      return 'Return'
    default:
      return metric
  }
}
