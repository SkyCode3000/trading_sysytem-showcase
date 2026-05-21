import type {
  BarData,
  CandlestickData,
  HistogramData,
  UTCTimestamp,
  WhitespaceData,
} from 'lightweight-charts'
import { FALLBACK_PALETTE, TV_THEME } from '../../chart/theme'
import type { BarPlot, CandlePlot } from '../../lib/api'
import { clampShowLast, colorFromRgba, toTimestamp } from './helpers'

export const buildCandles = (
  bars: { time: number; open: number; high: number; low: number; close: number }[],
  barcolors: (number | null)[]
): CandlestickData<UTCTimestamp>[] =>
  bars.map((bar, index) => {
    const time = toTimestamp(bar.time)
    const colorOverride = colorFromRgba(barcolors[index])
    const candle: CandlestickData<UTCTimestamp> = {
      time,
      open: bar.open,
      high: bar.high,
      low: bar.low,
      close: bar.close,
    }
    if (colorOverride) {
      candle.color = colorOverride
      candle.wickColor = colorOverride
      candle.borderColor = colorOverride
    }
    return candle
  })

export const buildVolume = (
  bars: { time: number; open: number; close: number; volume: number }[]
): HistogramData<UTCTimestamp>[] =>
  bars.map((bar) => ({
    time: toTimestamp(bar.time),
    value: bar.volume,
    color: bar.close >= bar.open ? `${TV_THEME.up}55` : `${TV_THEME.down}55`,
  }))

export const buildBarPlotData = (
  bars: { time: number }[],
  plot: BarPlot,
  barIndexOffset: number = 0
): Array<BarData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> => {
  const data: Array<BarData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = []
  const { start, end } = clampShowLast(plot.open, plot.show_last)
  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= bars.length) {
      continue
    }
    if (
      plot.open[i] === null ||
      plot.high[i] === null ||
      plot.low[i] === null ||
      plot.close[i] === null
    ) {
      data.push({ time: toTimestamp(bars[shiftedIndex].time) })
      continue
    }
    const color = colorFromRgba(plot.color[i]) ?? FALLBACK_PALETTE[0]
    data.push({
      time: toTimestamp(bars[shiftedIndex].time),
      open: plot.open[i] as number,
      high: plot.high[i] as number,
      low: plot.low[i] as number,
      close: plot.close[i] as number,
      color,
    })
  }
  return data
}

export const buildCandlePlotData = (
  bars: { time: number }[],
  plot: CandlePlot,
  barIndexOffset: number = 0
): Array<CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> => {
  const data: Array<CandlestickData<UTCTimestamp> | WhitespaceData<UTCTimestamp>> = []
  const { start, end } = clampShowLast(plot.open, plot.show_last)
  for (let i = start; i < end; i += 1) {
    const shiftedIndex = i + barIndexOffset
    if (shiftedIndex < 0 || shiftedIndex >= bars.length) {
      continue
    }
    if (
      plot.open[i] === null ||
      plot.high[i] === null ||
      plot.low[i] === null ||
      plot.close[i] === null
    ) {
      data.push({ time: toTimestamp(bars[shiftedIndex].time) })
      continue
    }
    const color = colorFromRgba(plot.color[i]) ?? FALLBACK_PALETTE[0]
    const wickColor = colorFromRgba(plot.wickcolor[i]) ?? color
    const borderColor = colorFromRgba(plot.bordercolor[i]) ?? color
    data.push({
      time: toTimestamp(bars[shiftedIndex].time),
      open: plot.open[i] as number,
      high: plot.high[i] as number,
      low: plot.low[i] as number,
      close: plot.close[i] as number,
      color,
      wickColor,
      borderColor,
    })
  }
  return data
}
