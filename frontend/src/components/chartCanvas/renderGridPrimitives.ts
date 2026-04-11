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

const priceGridPrimitiveKeys = {
  main: 'mainPriceGridPrimitive',
  indicator: 'indicatorPriceGridPrimitive',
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
  if (!series || attached[pane]) return
  const source = useCustomVertGrid ? (gridLineTimes ?? []) : null
  const key = timeGridPrimitiveKeys[pane]
  const current = structure[key]
  if (!source || source.length === 0) {
    if (current) {
      series.detachPrimitive(current)
      structure[key] = null
    }
    attached[pane] = true
    return
  }
  if (structure.timeGridSource !== source || !current) {
    if (current) {
      series.detachPrimitive(current)
    }
    const primitive = new TimeGridLinesPrimitive(source)
    series.attachPrimitive(primitive)
    structure[key] = primitive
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
  if (!series || attached[pane]) return
  const source = prices && prices.length > 0 ? prices : null
  const key = priceGridPrimitiveKeys[pane]
  const sourceKey = priceGridSourceKeys[pane]
  const current = structure[key]
  if (!source) {
    if (current) {
      series.detachPrimitive(current)
      structure[key] = null
    }
    structure[sourceKey] = null
    attached[pane] = true
    return
  }
  if (structure[sourceKey] !== source || !current) {
    if (current) {
      series.detachPrimitive(current)
    }
    const primitive = new PriceGridLinesPrimitive(source)
    series.attachPrimitive(primitive)
    structure[key] = primitive
    structure[sourceKey] = source
  }
  attached[pane] = true
}
