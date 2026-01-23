import { useCallback, useEffect, useMemo } from 'react'
import { api } from '../lib/api'
import ChartCanvas from './ChartCanvas'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import type { OhlcvBar } from '../store/appStore'
import { DEFAULT_STYLE_SETTINGS } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat, type SeriesPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const mergeBarsWithShift = (existing: OhlcvBar[], incoming: OhlcvBar[]) => {
  const previousFirstTime = existing[0]?.time ?? null
  const merged = mergeBars(existing, incoming)
  if (!previousFirstTime) {
    return { merged, shift: 0 }
  }
  const shiftIndex = merged.findIndex((bar) => bar.time === previousFirstTime)
  if (shiftIndex > 0) {
    return { merged, shift: shiftIndex }
  }
  const fallbackShift = Math.max(merged.length - existing.length, 0)
  return { merged, shift: fallbackShift }
}

export default function ChartPanel() {
  const {
    bars,
    result,
    scriptMetadata,
    symbol,
    timeframe,
    setBars,
    marketSyminfo,
    realtimeSessionId,
    applyRealtimeSnapshot,
    styleSettings,
    plotStyles,
    visibilitySettings,
    inputValues,
    inputsSchema,
    chartViewRange,
    setChartViewRange,
  } = useAppStore(
    (state) => ({
      bars: state.bars,
      result: state.result,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      timeframe: state.timeframe,
      setBars: state.setBars,
      marketSyminfo: state.marketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
      styleSettings: state.styleSettings,
      plotStyles: state.plotStyles,
      visibilitySettings: state.visibilitySettings,
      inputValues: state.inputValues,
      inputsSchema: state.inputsSchema,
      chartViewRange: state.chartViewRange,
      setChartViewRange: state.setChartViewRange,
    }),
    shallow
  )

  const effectiveStyleSettings = styleSettings || DEFAULT_STYLE_SETTINGS
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const mainPriceFormat = useMemo(
    () => resolveMainPriceFormat(syminfo, bars),
    [syminfo, bars]
  )
  const precisionOverride =
    effectiveStyleSettings.precision === 'Default'
      ? null
      : Number(effectiveStyleSettings.precision)
  const statusLineFormat = useMemo<SeriesPriceFormat | null>(() => {
    if (precisionOverride === null || !Number.isFinite(precisionOverride)) {
      return mainPriceFormat
    }
    const precision = Math.max(0, Math.min(10, Math.round(precisionOverride)))
    return { minMove: Math.pow(10, -precision), precision }
  }, [mainPriceFormat, precisionOverride])
  const formatValue = useCallback(
    (value: number) => formatPriceValue(value, statusLineFormat),
    [statusLineFormat]
  )
  const statusLineInputs = useMemo(() => {
    if (!inputsSchema.length) return []
    return inputsSchema.map((input) => {
      const value = inputValues[input.id] ?? input.default
      return {
        id: input.id,
        label: input.title || input.id,
        value: String(value),
      }
    })
  }, [inputsSchema, inputValues])
  const statusLineValues = useMemo(() => {
    const plots = result?.plotDefinitions || []
    const plotValues = result?.plots || {}
    return plots
      .map((plot) => {
        const values = plotValues[plot.id]
        if (!values || values.length === 0) return null
        let latest: number | null = null
        for (let i = values.length - 1; i >= 0; i -= 1) {
          const value = values[i]
          if (value !== null && value !== undefined) {
            latest = value
            break
          }
        }
        if (latest === null || latest === undefined) return null
        return {
          id: plot.id,
          label: plot.title,
          value: formatValue(latest),
        }
      })
      .filter((item): item is { id: string; label: string; value: string } => Boolean(item))
  }, [result, formatValue])
  const showStatusLine =
    effectiveStyleSettings.valuesInStatusLine || effectiveStyleSettings.inputsInStatusLine

  useEffect(() => {
    if (!chartViewRange) return
    const timer = window.setTimeout(() => {
      setChartViewRange(null)
    }, 200)
    return () => window.clearTimeout(timer)
  }, [chartViewRange, setChartViewRange])

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest) => {
      const endTime = earliestTime - 1
      try {
        if (realtimeSessionId) {
          const historyRes = await api.realtimeHistory({
            session_id: realtimeSessionId,
            end_time: endTime,
            limit: 1000,
          })
          const newBars = historyRes.bars || []
          if (newBars.length > 0) {
            const currentBars = useAppStore.getState().bars
            const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
            setBars(merged)
            applyRealtimeSnapshot(historyRes.snapshot)
            return shift
          }
          return 0
        }

        const dataRes = await api.getData(symbol, timeframe, undefined, endTime, 1000)
        const newBars = dataRes.bars || []
        if (newBars.length > 0) {
          const currentBars = useAppStore.getState().bars
          const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
          setBars(merged)
          return shift
        }
        return 0
      } catch {
        return 0
      }
    },
    [symbol, timeframe, setBars, realtimeSessionId, applyRealtimeSnapshot]
  )

  return (
    <div className="relative h-full w-full">
      <ChartCanvas
        bars={bars}
        result={result}
        marketSyminfo={marketSyminfo}
        scriptMetadata={scriptMetadata}
        contextKey={`${symbol}:${timeframe}`}
        timeframe={timeframe}
        viewRange={chartViewRange ?? undefined}
        plotStyles={plotStyles}
        styleSettings={styleSettings}
        visibilitySettings={visibilitySettings}
        onRequestMoreHistory={handleRequestMoreHistory}
      />
      {showStatusLine && (
        <div className="absolute left-3 top-2 z-20 max-w-[70%] rounded-[6px] bg-[#111111cc] px-2 py-1 text-[12px] text-[#CFCFCF] shadow-[0_6px_16px_rgba(0,0,0,0.35)]">
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {effectiveStyleSettings.inputsInStatusLine &&
              statusLineInputs.map((item) => (
                <span key={`input-${item.id}`} className="flex items-center gap-1">
                  <span className="text-[#9A9A9A]">{item.label}:</span>
                  <span>{item.value}</span>
                </span>
              ))}
            {effectiveStyleSettings.valuesInStatusLine &&
              statusLineValues.map((item) => (
                <span key={`plot-${item.id}`} className="flex items-center gap-1">
                  <span className="text-[#9A9A9A]">{item.label}:</span>
                  <span>{item.value}</span>
                </span>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}
