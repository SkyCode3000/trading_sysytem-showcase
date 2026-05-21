import {
  ColorType,
  LineStyle,
  type DeepPartial,
  type ChartOptions,
  type LineWidth,
} from 'lightweight-charts'
import { TV_THEME, TV_THEME_FONT } from '../../chart/theme'

type ScaleMargins = { top: number; bottom: number }

export type ChartOptionsInput = {
  hideLabels: boolean
  hideGrid: boolean
  showScales: boolean
  useCustomVertGrid: boolean
  useCustomHorzGrid: boolean
  priceScaleWidth?: number
  priceScaleMargins?: ScaleMargins | null
  rightOffset: number
  barSpacing: number
  minBarSpacing: number
  backgroundColor?: string
  backgroundTopColor?: string
  backgroundBottomColor?: string
  gridColor?: string
}

export const buildChartOptions = ({
  backgroundColor,
  backgroundTopColor,
  backgroundBottomColor,
  gridColor,
  hideLabels,
  hideGrid,
  showScales,
  useCustomVertGrid,
  useCustomHorzGrid,
  priceScaleWidth,
  priceScaleMargins,
  rightOffset,
  barSpacing,
  minBarSpacing,
}: ChartOptionsInput): DeepPartial<ChartOptions> => ({
  layout: {
    background: backgroundColor
      ? {
          type: ColorType.Solid,
          color: backgroundColor,
        }
      : {
          type: ColorType.VerticalGradient,
          topColor: backgroundTopColor ?? TV_THEME.backgroundTop,
          bottomColor: backgroundBottomColor ?? TV_THEME.backgroundBottom,
        },
    textColor: TV_THEME.text,
    fontFamily: TV_THEME_FONT,
    panes: {
      separatorColor: gridColor ?? TV_THEME.grid,
      separatorHoverColor: 'transparent',
    },
  },
  localization: {
    locale: 'en-US',
  },
  grid: {
    vertLines: hideGrid
      ? { color: 'transparent', visible: false }
      : useCustomVertGrid
        ? { color: gridColor ?? TV_THEME.grid, visible: false }
        : hideLabels
          ? { color: 'transparent', visible: false }
        : { color: gridColor ?? TV_THEME.grid },
    horzLines: hideGrid
      ? { color: 'transparent', visible: false }
      : useCustomHorzGrid
        ? { color: gridColor ?? TV_THEME.grid, visible: false }
        : { color: gridColor ?? TV_THEME.grid },
  },
  crosshair: {
    mode: 0,
    vertLine: {
      color: TV_THEME.crosshair,
      width: 1 as LineWidth,
      style: LineStyle.Dashed,
    },
    horzLine: {
      color: TV_THEME.crosshair,
      width: 1 as LineWidth,
      style: LineStyle.Dashed,
    },
  },
  rightPriceScale: {
    borderColor: gridColor ?? TV_THEME.axisBorder,
    textColor: hideLabels ? 'transparent' : TV_THEME.text,
    visible: showScales,
    borderVisible: showScales,
    ticksVisible: showScales,
    minimumWidth:
      priceScaleWidth && Number.isFinite(priceScaleWidth) && priceScaleWidth > 0
        ? Math.round(priceScaleWidth)
        : 0,
    ...(priceScaleMargins ? { scaleMargins: priceScaleMargins } : {}),
  },
  timeScale: {
    borderColor: gridColor ?? TV_THEME.axisBorder,
    visible: showScales,
    timeVisible: showScales,
    secondsVisible: false,
    rightOffset,
    barSpacing,
    minBarSpacing,
  },
  handleScroll: {
    mouseWheel: true,
    pressedMouseMove: true,
    horzTouchDrag: true,
    vertTouchDrag: true,
  },
  handleScale: {
    mouseWheel: true,
    pinch: true,
    axisPressedMouseMove: true,
  },
})
