import {
  LineSeries,
  type IChartApi,
  type LineData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { OhlcvBar, StyleSettings } from '../../store/appStore'
import { toTimestamp, withAlpha } from './helpers'
import {
  PaneObjectsPrimitive,
  collectPanePriceRange,
  hasPaneObjects,
} from './objects'
import { recordChartPerf } from './perf'
import { buildPaneObjectInputs } from './renderObjectInputs'
import type { ChartRenderAttachments } from './renderTypes'
import type { SafeResult } from './safeResult'
import type { AnySeriesApi } from './seriesTypes'
import type { ChartStructure } from './structure'
import type { AttachGridLines, AttachPriceGridLines } from './renderBaseSeries'

export const buildPaneObjectCarrierData = (
  bars: OhlcvBar[],
  range: { min: number; max: number } | null
): Array<LineData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> =>
  bars.map((bar, index) => {
    if (!range) return { time: toTimestamp(bar.time) }
    if (index === 0) return { time: toTimestamp(bar.time), value: range.min }
    if (index === bars.length - 1) return { time: toTimestamp(bar.time), value: range.max }
    return { time: toTimestamp(bar.time) }
  })

export const clearPaneObjectCarrierSeries = (structure: ChartStructure) => {
  const carrier = structure.indicatorPaneObjectsSeries
  if (!carrier) return
  carrier.setData([])
  if (structure.indicatorSeries === carrier) {
    structure.indicatorSeries = null
  }
  structure.indicatorPaneObjectsSeries = null
}

export const detachIndicatorPaneObjectsPrimitive = (structure: ChartStructure) => {
  const primitive = structure.indicatorPaneObjectsPrimitive
  if (!primitive) return
  const owner =
    structure.indicatorPaneObjectsPrimitiveSeries ??
    structure.indicatorPaneObjectsSeries ??
    structure.indicatorSeries
  if (owner) {
    owner.detachPrimitive(primitive)
  }
  structure.indicatorPaneObjectsPrimitive = null
  structure.indicatorPaneObjectsPrimitiveSeries = null
}

export const renderPaneObjects = ({
  attachGridLines,
  attachPriceGridLines,
  attachments,
  barIndexOffset,
  bars,
  chart,
  indicatorPriceTicks,
  indicatorSeries,
  lineObjectsVisible,
  overlayEnabled,
  safeResult,
  settings,
  showIndicator,
  structure,
}: {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
  attachments: ChartRenderAttachments
  barIndexOffset?: number
  bars: OhlcvBar[]
  chart: IChartApi
  indicatorPriceTicks?: number[]
  indicatorSeries: AnySeriesApi | null
  lineObjectsVisible: boolean
  overlayEnabled: boolean
  safeResult: SafeResult
  settings: StyleSettings
  showIndicator: boolean
  structure: ChartStructure
}) => {
  const { mainInput, indicatorInput } = buildPaneObjectInputs({
    bars,
    barIndexOffset,
    lineObjectsVisible,
    overlayEnabled,
    safeResult,
    showBoxes: settings.showBoxes,
    showIndicator,
    showSignalLabels: settings.showSignalLabels,
    showTables: settings.showTables,
    structure,
  })
  if (hasPaneObjects(mainInput)) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (structure.mainPaneObjectsPrimitive) {
      structure.mainPaneObjectsPrimitive.setInput(mainInput)
    } else {
      const primitive = new PaneObjectsPrimitive(mainInput)
      structure.candleSeries.attachPrimitive(primitive)
      structure.mainPaneObjectsPrimitive = primitive
    }
    if (t0 > 0) recordChartPerf('render_main_objects_ms', performance.now() - t0)
  } else if (structure.mainPaneObjectsPrimitive) {
    structure.candleSeries.detachPrimitive(structure.mainPaneObjectsPrimitive)
    structure.mainPaneObjectsPrimitive = null
  }

  if (!overlayEnabled && structure.indicatorPaneIndex !== 0 && hasPaneObjects(indicatorInput)) {
    const t0 =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    let targetSeries: AnySeriesApi | null =
      structure.indicatorPaneObjectsSeries ?? indicatorSeries
    if (!targetSeries) {
      const range = collectPanePriceRange(indicatorInput)
      const dummySeries = chart.addSeries(
        LineSeries,
        {
          color: withAlpha(TV_THEME.textStrong, 0),
          lineWidth: 1,
          lineVisible: false,
          lastValueVisible: false,
          priceLineVisible: false,
        },
        structure.indicatorPaneIndex
      )
      dummySeries.setData(buildPaneObjectCarrierData(bars, range))
      attachments.createdSeries.push(dummySeries)
      attachGridLines(dummySeries, 'indicator')
      attachPriceGridLines(dummySeries, 'indicator', indicatorPriceTicks)
      targetSeries = dummySeries
      structure.indicatorPaneObjectsSeries = dummySeries
      structure.indicatorSeries = dummySeries
    }
    if (structure.indicatorPaneObjectsSeries) {
      structure.indicatorPaneObjectsSeries.setData(
        buildPaneObjectCarrierData(bars, collectPanePriceRange(indicatorInput))
      )
    }
    if (targetSeries) {
      if (
        structure.indicatorPaneObjectsPrimitive &&
        structure.indicatorPaneObjectsPrimitiveSeries === targetSeries
      ) {
        structure.indicatorPaneObjectsPrimitive.setInput(indicatorInput)
      } else {
        detachIndicatorPaneObjectsPrimitive(structure)
        const primitive = new PaneObjectsPrimitive(indicatorInput)
        targetSeries.attachPrimitive(primitive)
        structure.indicatorPaneObjectsPrimitive = primitive
        structure.indicatorPaneObjectsPrimitiveSeries = targetSeries
      }
    }
    if (t0 > 0) recordChartPerf('render_indicator_objects_ms', performance.now() - t0)
  } else if (structure.indicatorPaneObjectsPrimitive) {
    detachIndicatorPaneObjectsPrimitive(structure)
    clearPaneObjectCarrierSeries(structure)
  } else if (structure.indicatorPaneObjectsSeries) {
    clearPaneObjectCarrierSeries(structure)
  }
}
