import { PriceGridLinesPrimitive, TimeGridLinesPrimitive } from './gridLines'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'

export type TimeGridPane = 'main' | 'indicator' | 'volume'
export type PriceGridPane = 'main' | 'indicator'
export type TimeGridAttachmentState = Record<TimeGridPane, boolean>
export type PriceGridAttachmentState = Record<PriceGridPane, boolean>

const timeGridPrimitiveKeys = {
  main: 'mainTimeGridPrimitive',
  indicator: 'indicatorTimeGridPrimitive',
  volume: 'volumeTimeGridPrimitive',
} as const

const timeGridSeriesKeys = {
  main: 'mainTimeGridSeries',
  indicator: 'indicatorTimeGridSeries',
  volume: 'volumeTimeGridSeries',
} as const

const timeGridSourceKeys = {
  main: 'mainTimeGridSource',
  indicator: 'indicatorTimeGridSource',
  volume: 'volumeTimeGridSource',
} as const

const priceGridPrimitiveKeys = {
  main: 'mainPriceGridPrimitive',
  indicator: 'indicatorPriceGridPrimitive',
} as const

const priceGridSeriesKeys = {
  main: 'mainPriceGridSeries',
  indicator: 'indicatorPriceGridSeries',
} as const

const priceGridSourceKeys = {
  main: 'mainPriceTicksSource',
  indicator: 'indicatorPriceTicksSource',
} as const

export const attachTimeGridLines = ({
  attached,
  gridLineTimes,
  pane,
  series,
  structure,
  useCustomVertGrid,
}: {
  attached: TimeGridAttachmentState
  gridLineTimes?: number[]
  pane: TimeGridPane
  series: AnySeriesApi | null
  structure: ChartStructure
  useCustomVertGrid: boolean
}) => {
  if (attached[pane]) return
  const key = timeGridPrimitiveKeys[pane]
  const seriesKey = timeGridSeriesKeys[pane]
  const sourceKey = timeGridSourceKeys[pane]
  const current = structure[key]
  const currentSeries = structure[seriesKey]
  const previousSeries = currentSeries ?? series
  const source = useCustomVertGrid && series ? (gridLineTimes ?? []) : null
  if (!source || source.length === 0) {
    if (current) {
      previousSeries?.detachPrimitive(current)
      structure[key] = null
    }
    structure[seriesKey] = null
    structure[sourceKey] = null
    attached[pane] = true
    return
  }
  if (!series) return
  if (structure[sourceKey] !== source || !current || currentSeries !== series) {
    if (current && previousSeries) {
      previousSeries.detachPrimitive(current)
    }
    const primitive = new TimeGridLinesPrimitive(source)
    series.attachPrimitive(primitive)
    structure[key] = primitive
    structure[seriesKey] = series
    structure[sourceKey] = source
    structure.timeGridSource = source
  }
  attached[pane] = true
}

export const attachPriceGridLines = ({
  attached,
  pane,
  prices,
  series,
  structure,
}: {
  attached: PriceGridAttachmentState
  pane: PriceGridPane
  prices?: number[]
  series: AnySeriesApi | null
  structure: ChartStructure
}) => {
  if (attached[pane]) return
  const key = priceGridPrimitiveKeys[pane]
  const seriesKey = priceGridSeriesKeys[pane]
  const sourceKey = priceGridSourceKeys[pane]
  const current = structure[key]
  const currentSeries = structure[seriesKey]
  const previousSeries = currentSeries ?? series
  const source = series && prices && prices.length > 0 ? prices : null
  if (!source) {
    if (current) {
      previousSeries?.detachPrimitive(current)
      structure[key] = null
    }
    structure[seriesKey] = null
    structure[sourceKey] = null
    attached[pane] = true
    return
  }
  if (!series) return
  if (structure[sourceKey] !== source || !current || currentSeries !== series) {
    if (current && previousSeries) {
      previousSeries.detachPrimitive(current)
    }
    const primitive = new PriceGridLinesPrimitive(source)
    series.attachPrimitive(primitive)
    structure[key] = primitive
    structure[seriesKey] = series
    structure[sourceKey] = source
  }
  attached[pane] = true
}
