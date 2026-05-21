import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'
import { TV_THEME } from '../../chart/theme'
import { alignPlotValues } from './plotSeries'
import { clampShowLast, colorFromRgba, toTimestamp } from './helpers'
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
  hlineDefMap: Map<string, SafeResult['hlines'][number]>
  mainPriceFormat: SeriesPriceFormat | null
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  plotValues: SafeResult['plots']
  precisionOverride: number | null
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showIndicator: boolean
  structure: ChartStructure
}

export function buildFillBandData({
  aligned1,
  aligned2,
  bars,
  fillGaps,
  showLast,
}: {
  aligned1: Array<number | null | undefined>
  aligned2: Array<number | null | undefined>
  bars: OhlcvBar[]
  fillGaps: boolean
  showLast?: number | null
}): FillBandData[] {
  const visibleRange = clampShowLast(bars, showLast)
  let last1: number | null = null
  let last2: number | null = null

  return bars.map((bar, idx) => {
    if (idx < visibleRange.start || idx >= visibleRange.end) {
      return { time: toTimestamp(bar.time) }
    }

    const raw1 = aligned1[idx]
    const raw2 = aligned2[idx]
    if (raw1 !== null && raw1 !== undefined) last1 = raw1
    if (raw2 !== null && raw2 !== undefined) last2 = raw2

    const v1 = raw1 ?? (fillGaps ? last1 : null)
    const v2 = raw2 ?? (fillGaps ? last2 : null)
    if (v1 === null || v2 === null) {
      return { time: toTimestamp(bar.time) }
    }
    return {
      time: toTimestamp(bar.time),
      upper: Math.max(v1, v2),
      lower: Math.min(v1, v2),
    }
  })
}

export function renderFillSeries({
  barIndexOffset,
  bars,
  hlineDefMap,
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
    const hline1 = hlineDefMap.get(fill.plot1_id)
    const hline2 = hlineDefMap.get(fill.plot2_id)
    const values1 = plotValues[fill.plot1_id]
    const values2 = plotValues[fill.plot2_id]

    if ((!plot1 && !hline1) || (!plot2 && !hline2)) return
    if ((plot1 && !values1) || (plot2 && !values2)) return

    const fillSeries = structure.fillSeries.get(`${fill.plot1_id}:${fill.plot2_id}`)
    if (!fillSeries) return
    const fillGaps = fill.fillgaps ?? true
    if (!isPlotPaneDisplayEnabled(fill.display)) {
      fillSeries.applyOptions({ visible: false })
      structure.fillSeriesDataRefs.set(`${fill.plot1_id}:${fill.plot2_id}`, {
        bars,
        plot1: plot1 ?? hline1,
        plot2: plot2 ?? hline2,
        values1: values1 ?? null,
        values2: values2 ?? null,
        barIndexOffset: barIndexOffset ?? 0,
        showLast: fill.show_last ?? null,
        fillGaps,
        visible: false,
      })
      return
    }

    const fillColor = colorFromRgba(fill.color) ?? TV_THEME.text
    const targetPaneIndex =
      plot1?.force_overlay || scriptMetadata?.overlay ? 0 : structure.indicatorPaneIndex
    const fillPriceFormat = plot1
      ? resolvePlotPriceFormat(plot1, targetPaneIndex, mainPriceFormat, precisionOverride)
      : targetPaneIndex === 0
        ? mainPriceFormat
        : null
    const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
    const fillKey = `${fill.plot1_id}:${fill.plot2_id}`
    const fillCache = structure.fillSeriesDataRefs.get(fillKey)
    const normalizedBarIndexOffset = barIndexOffset ?? 0
    const fillChanged =
      !fillCache ||
      fillCache.bars !== bars ||
      fillCache.plot1 !== (plot1 ?? hline1) ||
      fillCache.plot2 !== (plot2 ?? hline2) ||
      fillCache.values1 !== (values1 ?? null) ||
      fillCache.values2 !== (values2 ?? null) ||
      fillCache.barIndexOffset !== normalizedBarIndexOffset ||
      fillCache.showLast !== (fill.show_last ?? null) ||
      fillCache.fillGaps !== fillGaps ||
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
      const aligned1 = plot1
        ? alignPlotValues(plot1, values1 ?? [], bars.length, normalizedBarIndexOffset)
        : new Array<number | null>(bars.length).fill(hline1?.price ?? null)
      const aligned2 = plot2
        ? alignPlotValues(plot2, values2 ?? [], bars.length, normalizedBarIndexOffset)
        : new Array<number | null>(bars.length).fill(hline2?.price ?? null)
      const fillData = buildFillBandData({
        aligned1,
        aligned2,
        bars,
        fillGaps,
        showLast: fill.show_last,
      })
      fillSeries.setData(fillData)
      structure.fillSeriesDataRefs.set(fillKey, {
        bars,
        plot1: plot1 ?? hline1,
        plot2: plot2 ?? hline2,
        values1: values1 ?? null,
        values2: values2 ?? null,
        barIndexOffset: normalizedBarIndexOffset,
        showLast: fill.show_last ?? null,
        fillGaps,
        visible: true,
      })
    }
  })
  if (t0 > 0) recordChartPerf('render_fills_ms', performance.now() - t0)
}
