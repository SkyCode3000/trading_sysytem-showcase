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

type LabelEntry = {
  color: string
  key: string
  scale: 'main' | 'benchmark'
  value: number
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
  const height = 390
  const left = 18
  const right = 78
  const top = 18
  const mainHeight = 248
  const riskTop = top + mainHeight + 36
  const riskHeight = 58
  const bottom = 30
  const innerWidth = width - left - right
  const innerHeight = mainHeight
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
  const mainValues = [
    0,
    ...(layers.equity || !layers.buyHold ? alignedEquity : []),
    ...(!layers.equity && layers.buyHold ? alignedBuyHold : []),
  ]
  const { min: mainMinValue, max: mainMaxValue, ticks: yTickValues } = buildNiceScale(mainValues, 5)
  const { min: benchmarkMinValue, max: benchmarkMaxValue } = buildNiceScale([0, ...alignedBuyHold], 5)
  const mainSpan = mainMaxValue - mainMinValue || 1
  const benchmarkSpan = benchmarkMaxValue - benchmarkMinValue || 1
  const mainTickPrecision = mainSpan < 1 ? 2 : mainSpan < 8 ? 1 : 0
  const zeroY = top + ((mainMaxValue - 0) / mainSpan) * mainHeight
  const drawdownMin = Math.min(0, ...alignedDrawdown.filter(Number.isFinite))
  const drawdownSpan = Math.abs(drawdownMin) || 1
  const pnlMaxAbs = Math.max(1, ...alignedPnlBars.filter(Number.isFinite).map((value) => Math.abs(value)))
  const pnlBaselineY = riskTop + riskHeight * 0.52

  const xAt = (index: number) => {
    if (alignedTimes.length <= 1) return left + innerWidth / 2
    return left + (index / (alignedTimes.length - 1)) * innerWidth
  }
  const yAt = (value: number) => top + ((mainMaxValue - value) / mainSpan) * mainHeight
  const benchmarkYAt = (value: number) => top + ((benchmarkMaxValue - value) / benchmarkSpan) * mainHeight
  const drawdownYAt = (value: number) => {
    const normalized = Math.abs(value) / drawdownSpan
    return riskTop + normalized * riskHeight
  }
  const pnlYAt = (value: number) => {
    const halfHeight = riskHeight * 0.36
    return pnlBaselineY - (value / pnlMaxAbs) * halfHeight
  }
  const pathOf = (values: number[]) =>
    values
      .slice(0, alignedTimes.length)
      .map((value, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index).toFixed(2)} ${yAt(value).toFixed(2)}`)
      .join(' ')
  const benchmarkPathOf = (values: number[]) =>
    values
      .slice(0, alignedTimes.length)
      .map((value, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index).toFixed(2)} ${benchmarkYAt(value).toFixed(2)}`)
      .join(' ')
  const drawdownPathOf = (values: number[]) =>
    values
      .slice(0, alignedTimes.length)
      .map((value, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index).toFixed(2)} ${drawdownYAt(value).toFixed(2)}`)
      .join(' ')

  const yTicks = yTickValues.map((value) => ({ value, y: yAt(value) }))
  const tickCount = Math.min(Math.max(2, Math.floor(innerWidth / 170)), Math.max(1, alignedTimes.length))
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
  const barWidth = alignedTimes.length > 0 ? Math.max(2, Math.min(9, innerWidth / Math.max(alignedTimes.length, 82))) : 5
  const endLabels = [
    layers.buyHold && alignedBuyHold.length > 0
      ? { key: 'buyHold', scale: 'benchmark', value: alignedBuyHold[alignedBuyHold.length - 1], color: 'hsl(var(--tv-amber))' }
      : null,
    layers.equity && alignedEquity.length > 0
      ? { key: 'equity', scale: 'main', value: alignedEquity[alignedEquity.length - 1], color: 'hsl(var(--tv-green))' }
      : null,
  ]
    .filter((entry): entry is LabelEntry => Boolean(entry))
    .sort((leftLabel, rightLabel) => labelYAt(leftLabel) - labelYAt(rightLabel))
    .map((entry, index, array) => {
      const previousY = index > 0 ? labelYAt(array[index - 1]!) : null
      const baseY = labelYAt(entry)
      const resolvedY = previousY === null ? baseY : Math.max(baseY, previousY + 20)
      return { ...entry, y: clamp(resolvedY, top + 12, top + mainHeight - 10) }
    })

  function labelYAt(entry: LabelEntry) {
    return entry.scale === 'benchmark' ? benchmarkYAt(entry.value) : yAt(entry.value)
  }

  return {
    height,
    left,
    right,
    top,
    bottom,
    innerWidth,
    innerHeight,
    mainMinValue,
    mainMaxValue,
    mainTickPrecision,
    zeroY,
    riskTop,
    riskHeight,
    pnlBaselineY,
    drawdownMin,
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
    benchmarkYAt,
    drawdownYAt,
    pnlYAt,
    pathOf,
    benchmarkPathOf,
    drawdownPathOf,
  }
}
