import { buildNiceScale, clamp } from './chartSvg'

export type OverviewLayers = {
  equity: boolean
  buyHold: boolean
  pnlBars: boolean
  drawdown: boolean
}

type OverviewChartModelInput = {
  layers: OverviewLayers
  times: number[]
  equityPercent: number[]
  buyHoldPercent: number[]
  drawdownPercent: number[]
  pnlDeltaPercent: number[]
  width: number
}

export const buildOverviewChartModel = ({
  layers,
  times,
  equityPercent,
  buyHoldPercent,
  drawdownPercent,
  pnlDeltaPercent,
  width,
}: OverviewChartModelInput) => {
  const height = 360
  const left = 18
  const right = 70
  const top = 16
  const bottom = 34
  const innerWidth = width - left - right
  const innerHeight = height - top - bottom
  const seriesLength = Math.min(
    times.length,
    equityPercent.length || times.length,
    buyHoldPercent.length || times.length,
    drawdownPercent.length || times.length,
    pnlDeltaPercent.length || times.length
  )
  const alignedTimes = times.slice(0, seriesLength)
  const alignedEquity = equityPercent.slice(0, seriesLength)
  const alignedBuyHold = buyHoldPercent.slice(0, seriesLength)
  const alignedDrawdown = drawdownPercent.slice(0, seriesLength)
  const alignedPnlBars = pnlDeltaPercent.slice(0, seriesLength)
  const visibleValues = [
    0,
    ...(layers.equity ? alignedEquity : []),
    ...(layers.buyHold ? alignedBuyHold : []),
    ...(layers.drawdown ? alignedDrawdown : []),
    ...(layers.pnlBars ? alignedPnlBars : []),
  ]
  const { min: minValue, max: maxValue, ticks: yTickValues } = buildNiceScale(visibleValues, 5)
  const span = maxValue - minValue || 1
  const zeroY = top + ((maxValue - 0) / span) * innerHeight

  const xAt = (index: number) => {
    if (alignedTimes.length <= 1) return left + innerWidth / 2
    return left + (index / (alignedTimes.length - 1)) * innerWidth
  }
  const yAt = (value: number) => top + ((maxValue - value) / span) * innerHeight
  const pathOf = (values: number[]) =>
    values
      .slice(0, alignedTimes.length)
      .map((value, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index).toFixed(2)} ${yAt(value).toFixed(2)}`)
      .join(' ')

  const yTicks = yTickValues.map((value) => ({ value, y: yAt(value) }))
  const tickCount = Math.min(Math.max(2, Math.floor(innerWidth / 160)), Math.max(1, alignedTimes.length))
  const first = alignedTimes[0]
  const last = alignedTimes[alignedTimes.length - 1]
  const spanMs = typeof first === 'number' && typeof last === 'number' ? Math.max(0, last - first) : 0
  const xTickFormatter = new Intl.DateTimeFormat(
    'en-US',
    spanMs <= 120 * 24 * 60 * 60 * 1000
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', year: 'numeric' }
  )
  const xTicks = Array.from({ length: tickCount }, (_, index) => {
    const position =
      alignedTimes.length <= 1 ? 0 : Math.round((index / Math.max(1, tickCount - 1)) * (alignedTimes.length - 1))
    return {
      x: xAt(position),
      label: alignedTimes[position] ? xTickFormatter.format(new Date(alignedTimes[position])) : '',
    }
  }).filter((tick, index, array) => tick.label && (index === 0 || tick.label !== array[index - 1].label))
  const barWidth = alignedTimes.length > 0 ? Math.max(3, Math.min(12, innerWidth / Math.max(alignedTimes.length, 44))) : 6
  const endLabels = [
    layers.buyHold && alignedBuyHold.length > 0
      ? { key: 'buyHold', value: alignedBuyHold[alignedBuyHold.length - 1], color: 'hsl(var(--tv-amber))' }
      : null,
    layers.equity && alignedEquity.length > 0
      ? { key: 'equity', value: alignedEquity[alignedEquity.length - 1], color: 'hsl(var(--tv-green))' }
      : null,
    layers.drawdown && alignedDrawdown.length > 0
      ? { key: 'drawdown', value: alignedDrawdown[alignedDrawdown.length - 1], color: 'hsl(var(--tv-red))' }
      : null,
  ]
    .filter((entry): entry is { key: string; value: number; color: string } => Boolean(entry))
    .sort((leftLabel, rightLabel) => yAt(leftLabel.value) - yAt(rightLabel.value))
    .map((entry, index, array) => {
      const previousY = index > 0 ? array[index - 1]!.value : null
      const baseY = yAt(entry.value)
      const resolvedY =
        previousY === null ? baseY : Math.max(baseY, yAt(previousY) + 18)
      return { ...entry, y: clamp(resolvedY, top + 12, height - bottom - 10) }
    })

  return {
    height,
    left,
    right,
    top,
    bottom,
    innerWidth,
    innerHeight,
    minValue,
    zeroY,
    alignedEquity,
    alignedBuyHold,
    alignedDrawdown,
    alignedPnlBars,
    yTicks,
    xTicks,
    barWidth,
    endLabels,
    xAt,
    yAt,
    pathOf,
  }
}
