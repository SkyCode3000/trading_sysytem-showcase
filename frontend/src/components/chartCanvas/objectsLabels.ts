import type {
  PaneObjectsInput,
  PreparedLabel,
  RenderLabel,
} from './objectsTypes'
import type { ObjectLabelStyle } from './helpers'

export const resolvePreparedLabelPriceValue = (
  prepared: PreparedLabel,
  timeIndex: Map<number, number>,
  bars: PaneObjectsInput['bars'],
  barIndexOffsetValue: number,
) => {
  const label = prepared.source
  if (prepared.yloc === 'price') return label.y

  const barIndex =
    prepared.xloc === 'bar_time'
      ? timeIndex.get(label.x) ?? null
      : Math.round(label.x + barIndexOffsetValue)

  if (barIndex === null || barIndex < 0 || barIndex >= bars.length) {
    return label.y
  }

  const bar = bars[barIndex]
  return prepared.yloc === 'abovebar' ? bar.high : bar.low
}

export const buildRenderLabel = (
  prepared: PreparedLabel,
  x: number,
  y: number,
): RenderLabel => {
  const width = prepared.width
  const height = prepared.height
  const pointerSize = 6
  let left = x - width / 2
  let top = y - height / 2
  let pointerPoints: RenderLabel['pointerPoints']

  if (prepared.pointer === 'up') {
    top = y + pointerSize
    pointerPoints = [x, y, x - pointerSize, top, x + pointerSize, top]
  } else if (prepared.pointer === 'down') {
    top = y - pointerSize - height
    pointerPoints = [x, y, x - pointerSize, top + height, x + pointerSize, top + height]
  } else if (prepared.pointer === 'left') {
    left = x + pointerSize
    pointerPoints = [x, y, left, y - pointerSize, left, y + pointerSize]
  } else if (prepared.pointer === 'right') {
    left = x - pointerSize - width
    pointerPoints = [x, y, left + width, y - pointerSize, left + width, y + pointerSize]
  }

  if (prepared.style === 'labelLowerLeft') {
    left = x + pointerSize
    top = y + pointerSize
    pointerPoints = [x, y, left, top, left + pointerSize, top]
  } else if (prepared.style === 'labelLowerRight') {
    left = x - pointerSize - width
    top = y + pointerSize
    pointerPoints = [x, y, left + width, top, left + width - pointerSize, top]
  } else if (prepared.style === 'labelUpperLeft') {
    left = x + pointerSize
    top = y - pointerSize - height
    pointerPoints = [x, y, left, top + height, left + pointerSize, top + height]
  } else if (prepared.style === 'labelUpperRight') {
    left = x - pointerSize - width
    top = y - pointerSize - height
    pointerPoints = [x, y, left + width, top + height, left + width - pointerSize, top + height]
  }

  const textX =
    prepared.align === 'left'
      ? left + prepared.paddingX
      : prepared.align === 'right'
        ? left + width - prepared.paddingX
        : left + width / 2
  const textY = top + height / 2
  const markerSize = Math.max(10, prepared.fontSize + 2)
  const markerStyleSize = markerSizeForLabelStyle(prepared.style, markerSize)

  return {
    text: prepared.text,
    lines: prepared.lines,
    bgColor: prepared.bgColor,
    textColor: prepared.textColor,
    font: prepared.font,
    fontSize: prepared.fontSize,
    lineHeight: prepared.lineHeight,
    align: prepared.align,
    baseline: 'middle',
    style: prepared.style,
    width,
    height,
    left,
    top,
    textX,
    textY,
    markerX: x,
    markerY: y,
    markerSize: markerStyleSize,
    pointerPoints,
  }
}

export const labelYlocVerticalOffsetPx = (prepared: PreparedLabel): number => {
  if (prepared.yloc === 'abovebar') {
    return -Math.max(7, Math.round(prepared.fontSize / 2 + 4))
  }
  if (prepared.yloc === 'belowbar') {
    return Math.max(7, Math.round(prepared.fontSize / 2 + 4))
  }
  return 0
}

const markerSizeForLabelStyle = (style: ObjectLabelStyle, baseSize: number): number => {
  switch (style) {
    case 'arrowUp':
    case 'arrowDown':
    case 'flag':
      return Math.max(12, baseSize + 3)
    default:
      return baseSize
  }
}
