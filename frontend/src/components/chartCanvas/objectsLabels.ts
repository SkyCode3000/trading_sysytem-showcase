import type {
  PaneObjectsInput,
  PreparedLabel,
  RenderLabel,
} from './objectsTypes'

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
  let left = x - width / 2
  let top = y - height / 2
  if (prepared.pointer === 'up') {
    top -= height / 2
  } else if (prepared.pointer === 'down') {
    top += height / 2
  } else if (prepared.pointer === 'left') {
    left -= width / 2
  } else if (prepared.pointer === 'right') {
    left += width / 2
  }

  const pointerSize = 6
  const pointerPoints =
    prepared.pointer === 'up'
      ? ([x, top, x - pointerSize, top - pointerSize, x + pointerSize, top - pointerSize] as [
          number,
          number,
          number,
          number,
          number,
          number,
        ])
      : prepared.pointer === 'down'
        ? ([
            x,
            top + height,
            x - pointerSize,
            top + height + pointerSize,
            x + pointerSize,
            top + height + pointerSize,
          ] as [number, number, number, number, number, number])
        : prepared.pointer === 'left'
          ? ([left, y, left - pointerSize, y - pointerSize, left - pointerSize, y + pointerSize] as [
              number,
              number,
              number,
              number,
              number,
              number,
            ])
          : prepared.pointer === 'right'
            ? ([
                left + width,
                y,
                left + width + pointerSize,
                y - pointerSize,
                left + width + pointerSize,
                y + pointerSize,
              ] as [number, number, number, number, number, number])
            : undefined
  const textX =
    prepared.align === 'left'
      ? left + prepared.paddingX
      : prepared.align === 'right'
        ? left + width - prepared.paddingX
        : left + width / 2
  const textY = top + height / 2

  return {
    text: prepared.text,
    bgColor: prepared.bgColor,
    textColor: prepared.textColor,
    font: prepared.font,
    align: prepared.align,
    baseline: 'middle',
    width,
    height,
    left,
    top,
    textX,
    textY,
    pointerPoints,
  }
}
