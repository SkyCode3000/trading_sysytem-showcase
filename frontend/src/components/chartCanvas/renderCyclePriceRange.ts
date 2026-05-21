import type { IChartApi } from 'lightweight-charts'
import type { ChartPriceRanges } from './types'
import type { ChartStructure } from './structure'
import type { ChartRenderRefs } from './renderCycleTypes'

type ScaleMargins = { top: number; bottom: number }

const isFinitePriceRange = (range?: { min: number; max: number } | null) =>
  Boolean(
    range &&
      Number.isFinite(range.min) &&
      Number.isFinite(range.max) &&
      range.min !== range.max
  )

export const applyExplicitOrPersistedPriceRanges = ({
  chart,
  priceRanges,
  priceScaleMargins,
  refs,
  structure,
}: {
  chart: IChartApi
  priceRanges?: ChartPriceRanges
  priceScaleMargins?: ScaleMargins | null
  refs: ChartRenderRefs
  structure: ChartStructure
}) => {
  const {
    needsPriceRangeRestoreRef,
    persistedIndicatorPaneIndexRef,
    persistedPriceRangesRef,
  } = refs
  const hasMainRange = isFinitePriceRange(priceRanges?.main)
  const hasIndicatorRange = isFinitePriceRange(priceRanges?.indicator)

  let appliedExplicitRange = false
  if (hasMainRange) {
    const mainScale = structure.candleSeries.priceScale()
    mainScale.applyOptions({
      autoScale: false,
      ...(priceScaleMargins ? { scaleMargins: priceScaleMargins } : {}),
    })
    mainScale.setVisibleRange({
      from: priceRanges!.main!.min,
      to: priceRanges!.main!.max,
    })
    appliedExplicitRange = true
  }
  if (hasIndicatorRange && structure.indicatorPaneIndex !== 0) {
    const indicatorScale =
      structure.indicatorSeries?.priceScale() ??
      chart.priceScale('right', structure.indicatorPaneIndex)
    indicatorScale.applyOptions({
      autoScale: false,
      ...(priceScaleMargins ? { scaleMargins: priceScaleMargins } : {}),
    })
    indicatorScale.setVisibleRange({
      from: priceRanges!.indicator!.min,
      to: priceRanges!.indicator!.max,
    })
    appliedExplicitRange = true
  }
  if (appliedExplicitRange) {
    needsPriceRangeRestoreRef.current = false
  }
  if (!appliedExplicitRange && needsPriceRangeRestoreRef.current && persistedPriceRangesRef.current) {
    const persistedRanges = persistedPriceRangesRef.current
    if (persistedRanges.main) {
      const mainScale = structure.candleSeries.priceScale()
      mainScale.applyOptions({
        autoScale: false,
        ...(priceScaleMargins ? { scaleMargins: priceScaleMargins } : {}),
      })
      mainScale.setVisibleRange({
        from: persistedRanges.main.min,
        to: persistedRanges.main.max,
      })
    }
    if (
      persistedRanges.indicator &&
      structure.indicatorPaneIndex !== 0 &&
      persistedIndicatorPaneIndexRef.current === structure.indicatorPaneIndex
    ) {
      const indicatorScale =
        structure.indicatorSeries?.priceScale() ??
        chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({
        autoScale: false,
        ...(priceScaleMargins ? { scaleMargins: priceScaleMargins } : {}),
      })
      indicatorScale.setVisibleRange({
        from: persistedRanges.indicator.min,
        to: persistedRanges.indicator.max,
      })
    }
    needsPriceRangeRestoreRef.current = false
  }
}

export const applyViewRangePriceOptions = ({
  chart,
  refs,
  structure,
  viewRange,
}: {
  chart: IChartApi
  refs: ChartRenderRefs
  structure: ChartStructure
  viewRange?: { priceRange?: { min: number; max: number }; autoScale?: boolean }
}) => {
  const { needsPriceRangeRestoreRef, persistedPriceRangesRef } = refs
  if (viewRange?.priceRange) {
    const mainScale = structure.candleSeries.priceScale()
    const min = viewRange.priceRange.min
    const max = viewRange.priceRange.max
    if (Number.isFinite(min) && Number.isFinite(max) && min !== max) {
      mainScale.applyOptions({ autoScale: false })
      mainScale.setVisibleRange({ from: min, to: max })
      persistedPriceRangesRef.current = { main: { min, max } }
      needsPriceRangeRestoreRef.current = false
    }
    return
  }

  if (viewRange?.autoScale) {
    const mainScale = structure.candleSeries.priceScale()
    mainScale.applyOptions({ autoScale: true })
    if (structure.indicatorPaneIndex !== 0) {
      const indicatorScale =
        structure.indicatorSeries?.priceScale() ??
        chart.priceScale('right', structure.indicatorPaneIndex)
      indicatorScale.applyOptions({ autoScale: true })
    }
    persistedPriceRangesRef.current = null
    needsPriceRangeRestoreRef.current = false
  }
}
