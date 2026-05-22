import type { ScriptMetadata } from '../../lib/api'
import type { OhlcvBar } from '../../store/appStore'
import { TV_THEME } from '../../chart/theme'
import { alignPlotValues, timeForPlotIndex } from './plotSeries'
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
import type { AttachGridLines, AttachPriceGridLines } from './renderBaseSeries'
import {
  resolveFillReferencePlot,
  resolveFillTargetPaneIndex,
} from './structurePlotModel'
import type { AnySeriesApi } from './seriesTypes'

type RenderFillSeriesInput = {
  attachGridLines: AttachGridLines
  attachPriceGridLines: AttachPriceGridLines
  barIndexOffset?: number
  bars: OhlcvBar[]
  hlineDefMap: Map<string, SafeResult['hlines'][number]>
  indicatorPriceTicks?: number[]
  indicatorSeries: AnySeriesApi | null
  mainPriceFormat: SeriesPriceFormat | null
  plotDefMap: Map<string, SafeResult['plotDefinitions'][number]>
  plotValues: SafeResult['plots']
  precisionOverride: number | null
  safeResult: SafeResult
  scriptMetadata: ScriptMetadata | null
  showIndicator: boolean
  structure: ChartStructure
}

export const shouldUseFillSeriesAsIndicatorAnchor = ({
  currentIndicatorSeries,
  fillVisible,
  indicatorPaneIndex,
  targetPaneIndex,
}: {
  currentIndicatorSeries: AnySeriesApi | null
  fillVisible: boolean
  indicatorPaneIndex: number
  targetPaneIndex: number
}): boolean =>
  fillVisible &&
  indicatorPaneIndex !== 0 &&
  targetPaneIndex === indicatorPaneIndex &&
  !currentIndicatorSeries

const isFillSeriesAnchor = (
  structure: ChartStructure,
  candidate: AnySeriesApi | null
): boolean => {
  if (!candidate) return false
  for (const fillSeries of structure.fillSeries.values()) {
    if (candidate === fillSeries) return true
  }
  return false
}

const clearFillSeriesAnchor = (structure: ChartStructure) => {
  const current = structure.indicatorSeries
  if (isFillSeriesAnchor(structure, current)) {
    structure.indicatorSeries = null
  }
}

export function buildFillBandData({
  aligned1,
  aligned2,
  bars,
  colors,
  topValues,
  bottomValues,
  topColors,
  bottomColors,
  fillGaps,
  showLast,
}: {
  aligned1: Array<number | null | undefined>
  aligned2: Array<number | null | undefined>
  bars: OhlcvBar[]
  colors?: Array<number | null | undefined> | null
  topValues?: Array<number | null | undefined> | null
  bottomValues?: Array<number | null | undefined> | null
  topColors?: Array<number | null | undefined> | null
  bottomColors?: Array<number | null | undefined> | null
  fillGaps: boolean
  showLast?: number | null
}): FillBandData[] {
  const dataLength = Math.max(
    bars.length,
    aligned1.length,
    aligned2.length,
    colors?.length ?? 0,
    topValues?.length ?? 0,
    bottomValues?.length ?? 0,
    topColors?.length ?? 0,
    bottomColors?.length ?? 0
  )
  if (dataLength <= 0) return []
  const visibleRange = clampShowLast(new Array(dataLength), showLast)
  let last1: number | null = null
  let last2: number | null = null
  const hasDynamicColors = colors !== null && colors !== undefined

  return Array.from({ length: dataLength }, (_, idx): FillBandData | null => {
    const rawTime = timeForPlotIndex(bars, idx)
    if (rawTime === null) return null
    const time = toTimestamp(rawTime)
    if (idx < visibleRange.start || idx >= visibleRange.end) {
      return { time }
    }

    const raw1 = aligned1[idx]
    const raw2 = aligned2[idx]
    if (raw1 !== null && raw1 !== undefined) last1 = raw1
    if (raw2 !== null && raw2 !== undefined) last2 = raw2

    const v1 = raw1 ?? (fillGaps ? last1 : null)
    const v2 = raw2 ?? (fillGaps ? last2 : null)
    if (v1 === null || v2 === null) {
      return { time }
    }
    const rawColor = colors?.[idx]
    if (hasDynamicColors && (rawColor === null || rawColor === undefined)) {
      return { time }
    }
    let upper = Math.max(v1, v2)
    let lower = Math.min(v1, v2)
    const topBound = topValues?.[idx]
    const bottomBound = bottomValues?.[idx]
    if (
      topBound !== null &&
      topBound !== undefined &&
      bottomBound !== null &&
      bottomBound !== undefined
    ) {
      const maxBound = Math.max(topBound, bottomBound)
      const minBound = Math.min(topBound, bottomBound)
      upper = Math.min(upper, maxBound)
      lower = Math.max(lower, minBound)
      if (upper <= lower) {
        return { time }
      }
    }
    const rawTopColor = topColors?.[idx]
    const rawBottomColor = bottomColors?.[idx]
    return {
      time,
      upper,
      lower,
      color: hasDynamicColors ? colorFromRgba(rawColor) : undefined,
      topColor:
        rawTopColor === null || rawTopColor === undefined
          ? undefined
          : (colorFromRgba(rawTopColor) ?? undefined),
      bottomColor:
        rawBottomColor === null || rawBottomColor === undefined
          ? undefined
          : (colorFromRgba(rawBottomColor) ?? undefined),
    }
  }).filter((point): point is FillBandData => point !== null)
}

const alignFillSeries = <T>(
  values: (T | null)[] | null | undefined,
  barsLength: number,
  offset: number,
  barIndexOffset: number,
  showLast?: number | null
): Array<T | null> | null => {
  if (!values) return null
  const aligned = new Array<T | null>(barsLength).fill(null)
  const { start, end } = clampShowLast(values, showLast)
  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + offset + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= barsLength) continue
    aligned[shiftedIndex] = values[i] ?? null
  }
  return aligned
}

export const alignFillColors = alignFillSeries<number>

export function renderFillSeries({
  attachGridLines,
  attachPriceGridLines,
  barIndexOffset,
  bars,
  hlineDefMap,
  indicatorPriceTicks,
  indicatorSeries,
  mainPriceFormat,
  plotDefMap,
  plotValues,
  precisionOverride,
  safeResult,
  scriptMetadata,
  showIndicator,
  structure,
}: RenderFillSeriesInput): AnySeriesApi | null {
  let nextIndicatorSeries = indicatorSeries
  if (!showIndicator) {
    structure.fillSeries.forEach((series) => {
      series.applyOptions({ visible: false })
      series.setData([])
    })
    structure.fillSeriesDataRefs.forEach((cache, key) => {
      structure.fillSeriesDataRefs.set(key, { ...cache, visible: false })
    })
    if (isFillSeriesAnchor(structure, nextIndicatorSeries)) {
      nextIndicatorSeries = null
    }
    clearFillSeriesAnchor(structure)
    return nextIndicatorSeries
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
    const isHlineToHlineFill = !plot1 && !plot2 && !!hline1 && !!hline2

    if ((!plot1 && !hline1) || (!plot2 && !hline2)) return
    if ((plot1 && !values1) || (plot2 && !values2)) return

    const fillKey = `${fill.plot1_id}:${fill.plot2_id}:${fill.title ?? ''}`
    const fillSeries = structure.fillSeries.get(fillKey)
    if (!fillSeries) return
    const fillGaps = fill.fillgaps ?? true
    if (!isPlotPaneDisplayEnabled(fill.display)) {
      fillSeries.applyOptions({ visible: false })
      structure.fillSeriesDataRefs.set(fillKey, {
        bars,
        plot1: plot1 ?? hline1,
        plot2: plot2 ?? hline2,
        values1: values1 ?? null,
        values2: values2 ?? null,
        colors: fill.colors ?? null,
        topValues: fill.top_values ?? null,
        bottomValues: fill.bottom_values ?? null,
        topColors: fill.top_colors ?? null,
        bottomColors: fill.bottom_colors ?? null,
        barIndexOffset: barIndexOffset ?? 0,
        showLast: fill.show_last ?? null,
        fillGaps,
        visible: false,
      })
      return
    }

    const fillColor = colorFromRgba(fill.color) ?? TV_THEME.text
    const referencePlot = resolveFillReferencePlot(plot1, plot2)
    const targetPaneIndex = resolveFillTargetPaneIndex(
      referencePlot,
      scriptMetadata,
      structure.indicatorPaneIndex
    )
    const fillPriceFormat = referencePlot
      ? resolvePlotPriceFormat(referencePlot, targetPaneIndex, mainPriceFormat, precisionOverride)
      : targetPaneIndex === 0
        ? mainPriceFormat
        : null
    const fillPriceFormatOptions = buildPriceFormatOptions(fillPriceFormat)
    const fillCache = structure.fillSeriesDataRefs.get(fillKey)
    const normalizedBarIndexOffset = barIndexOffset ?? 0
    const fillChanged =
      !fillCache ||
      fillCache.bars !== bars ||
      fillCache.plot1 !== (plot1 ?? hline1) ||
      fillCache.plot2 !== (plot2 ?? hline2) ||
      fillCache.values1 !== (values1 ?? null) ||
      fillCache.values2 !== (values2 ?? null) ||
      fillCache.colors !== (fill.colors ?? null) ||
      fillCache.topValues !== (fill.top_values ?? null) ||
      fillCache.bottomValues !== (fill.bottom_values ?? null) ||
      fillCache.topColors !== (fill.top_colors ?? null) ||
      fillCache.bottomColors !== (fill.bottom_colors ?? null) ||
      fillCache.barIndexOffset !== normalizedBarIndexOffset ||
      fillCache.showLast !== (fill.show_last ?? null) ||
      fillCache.fillGaps !== fillGaps ||
      !fillCache.visible

    const fillOptions = {
      color: fillColor,
      fillMode:
        fill.top_values || fill.bottom_values || fill.top_colors || fill.bottom_colors
          ? 'gradient'
          : 'solid',
      extendToPaneEdges: isHlineToHlineFill,
      visible: true,
      ...fillPriceFormatOptions,
    } as FillBandSeriesOptions
    const fillOptionsKey = optionKey(
      fillKey,
      fillColor,
      fillOptions.fillMode,
      fillOptions.extendToPaneEdges,
      fillOptions.visible,
      ...priceFormatKeyParts(fillPriceFormat)
    )
    if (structure.fillSeriesOptionKeys.get(fillKey) !== fillOptionsKey) {
      fillSeries.applyOptions(fillOptions)
      structure.fillSeriesOptionKeys.set(fillKey, fillOptionsKey)
    }
    if (fillChanged) {
      const fillDataLength = Math.max(
        bars.length,
        plot1 ? (values1?.length ?? 0) : 0,
        plot2 ? (values2?.length ?? 0) : 0,
        fill.colors?.length ?? 0,
        fill.top_values?.length ?? 0,
        fill.bottom_values?.length ?? 0,
        fill.top_colors?.length ?? 0,
        fill.bottom_colors?.length ?? 0
      )
      const aligned1 = plot1
        ? alignPlotValues(plot1, values1 ?? [], fillDataLength, normalizedBarIndexOffset)
        : new Array<number | null>(fillDataLength).fill(hline1?.price ?? null)
      const aligned2 = plot2
        ? alignPlotValues(plot2, values2 ?? [], fillDataLength, normalizedBarIndexOffset)
        : new Array<number | null>(fillDataLength).fill(hline2?.price ?? null)
      const fillOffset = plot1?.offset ?? plot2?.offset ?? 0
      const alignedColors = alignFillColors(
        fill.colors,
        fillDataLength,
        fillOffset,
        normalizedBarIndexOffset,
        fill.show_last
      )
      const alignedTopValues = alignFillSeries(
        fill.top_values,
        fillDataLength,
        fillOffset,
        normalizedBarIndexOffset,
        fill.show_last
      )
      const alignedBottomValues = alignFillSeries(
        fill.bottom_values,
        fillDataLength,
        fillOffset,
        normalizedBarIndexOffset,
        fill.show_last
      )
      const alignedTopColors = alignFillColors(
        fill.top_colors,
        fillDataLength,
        fillOffset,
        normalizedBarIndexOffset,
        fill.show_last
      )
      const alignedBottomColors = alignFillColors(
        fill.bottom_colors,
        fillDataLength,
        fillOffset,
        normalizedBarIndexOffset,
        fill.show_last
      )
      const fillData = buildFillBandData({
        aligned1,
        aligned2,
        bars,
        colors: alignedColors,
        topValues: alignedTopValues,
        bottomValues: alignedBottomValues,
        topColors: alignedTopColors,
        bottomColors: alignedBottomColors,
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
        colors: fill.colors ?? null,
        topValues: fill.top_values ?? null,
        bottomValues: fill.bottom_values ?? null,
        topColors: fill.top_colors ?? null,
        bottomColors: fill.bottom_colors ?? null,
        barIndexOffset: normalizedBarIndexOffset,
        showLast: fill.show_last ?? null,
        fillGaps,
        visible: true,
      })
    }
    if (
      shouldUseFillSeriesAsIndicatorAnchor({
        currentIndicatorSeries: nextIndicatorSeries,
        fillVisible: true,
        indicatorPaneIndex: structure.indicatorPaneIndex,
        targetPaneIndex,
      })
    ) {
      nextIndicatorSeries = fillSeries
      structure.indicatorSeries = fillSeries
      attachGridLines(fillSeries, 'indicator')
      attachPriceGridLines(fillSeries, 'indicator', indicatorPriceTicks)
    }
  })
  if (t0 > 0) recordChartPerf('render_fills_ms', performance.now() - t0)
  return nextIndicatorSeries
}
