import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'
import { TV_THEME } from '../../chart/theme'
import { alignPlotValues } from './plotSeries'
import { colorFromRgba, toTimestamp } from './helpers'
import {
  buildPriceFormatOptions,
  resolvePlotPriceFormat,
  type SeriesPriceFormat,
} from './priceFormat'
import {
  type FillBandData,
  type FillBandSeriesOptions,
} from './customSeries'
import { optionKey, priceFormatKeyParts } from './renderOptions'
import { recordChartPerf } from './perf'
import type { SafeResult } from './safeResult'
import type { ChartStructure } from './structure'
import { isPlotPaneDisplayEnabled } from './renderPlotContext'

type RenderFillSeriesInput = {
  barIndexOffset?: number
  bars: OhlcvBar[]
  mainPriceFormat: SeriesPriceFormat | null
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  plotValues: SafeResult['plots']
  precisionOverride: number | null
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showIndicator: boolean
  structure: ChartStructure
}

export function renderFillSeries({
  barIndexOffset,
  bars,
  mainPriceFormat,
  plotDefMap,
  plotValues,
  precisionOverride,
  safeResult,
  scriptMetadata,
  showIndicator,
  structure,
}: RenderFillSeriesInput) {
  if (!showIndicator) {
    structure.fillSeries.forEach((series) => {
      series.applyOptions({ visible: false })
      series.setData([])
    })
    structure.fillSeriesDataRefs.forEach((cache, key) => {
      structure.fillSeriesDataRefs.set(key, { ...cache, visible: false })
    })
    return
  }

  const t0 =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : 0
  safeResult.fills.forEach((fill) => {
    const plot1 = plotDefMap.get(fill.plot1_id)
    const plot2 = plotDefMap.get(fill.plot2_id)
    const values1 = plotValues[fill.plot1_id]
    const values2 = plotValues[fill.plot2_id]

    if (!plot1 || !plot2 || !values1 || !values2) return

    const fillSeries = structure.fillSeries.get(`${fill.plot1_id}:${fill.plot2_id}`)
    if (!fillSeries) return
    if (!isPlotPaneDisplayEnabled(fill.display)) {
      fillSeries.applyOptions({ visible: false })
      structure.fillSeriesDataRefs.set(`${fill.plot1_id}:${fill.plot2_id}`, {
        bars,
        plot1,
        plot2,
        values1,
        values2,
        barIndexOffset: barIndexOffset ?? 0,
        visible: false,
      })
      return
    }

    const fillColor = colorFromRgba(fill.color) ?? TV_THEME.text
    const targetPaneIndex =
      plot1.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
    const fillPriceFormat = resolvePlotPriceFormat(
      plot1,
      targetPaneIndex,
      mainPriceFormat,
      precisionOverride
    )
    const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
    const fillKey = `${fill.plot1_id}:${fill.plot2_id}`
    const fillCache = structure.fillSeriesDataRefs.get(fillKey)
    const normalizedBarIndexOffset = barIndexOffset ?? 0
    const fillChanged =
      !fillCache ||
      fillCache.bars !== bars ||
      fillCache.plot1 !== plot1 ||
      fillCache.plot2 !== plot2 ||
      fillCache.values1 !== values1 ||
      fillCache.values2 !== values2 ||
      fillCache.barIndexOffset !== normalizedBarIndexOffset ||
      !fillCache.visible

    const fillOptions = {
      color: fillColor,
      fillMode: 'solid',
      visible: true,
      ...fillPriceFormatOptions,
    } as FillBandSeriesOptions
    const fillOptionsKey = optionKey(
      fillKey,
      fillColor,
      fillOptions.visible,
      ...priceFormatKeyParts(fillPriceFormat)
    )
    if (structure.fillSeriesOptionKeys.get(fillKey) !== fillOptionsKey) {
      fillSeries.applyOptions(fillOptions)
      structure.fillSeriesOptionKeys.set(fillKey, fillOptionsKey)
    }
    if (fillChanged) {
      const aligned1 = alignPlotValues(plot1, values1, bars.length, normalizedBarIndexOffset)
      const aligned2 = alignPlotValues(plot2, values2, bars.length, normalizedBarIndexOffset)
      const fillData: FillBandData[] = bars.map((bar, idx) => {
        const v1 = aligned1[idx]
        const v2 = aligned2[idx]
        if (v1 === null || v1 === undefined || v2 === null || v2 === undefined) {
          return { time: toTimestamp(bar.time) }
        }
        return {
          time: toTimestamp(bar.time),
          upper: Math.max(v1, v2),
          lower: Math.min(v1, v2),
        }
      })
      fillSeries.setData(fillData)
      structure.fillSeriesDataRefs.set(fillKey, {
        bars,
        plot1,
        plot2,
        values1,
        values2,
        barIndexOffset: normalizedBarIndexOffset,
        visible: true,
      })
    }
  })
  if (t0 > 0) recordChartPerf('render_fills_ms', performance.now() - t0)
}
