import { isNaF64, resolveXloc, resolveYloc } from './helpers'
import type { PaneObjectsInput } from './objectsTypes'

export const collectPanePriceRange = (
  input: PaneObjectsInput
): { min: number; max: number } | null => {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const barIndexOffsetValue = Number.isFinite(input.barIndexOffset)
    ? (input.barIndexOffset as number)
    : 0
  const timeIndex = new Map<number, number>()
  input.bars.forEach((bar, index) => {
    timeIndex.set(bar.time, index)
  })

  const consider = (value: number) => {
    if (isNaF64(value)) return
    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  input.lines.forEach((line) => {
    consider(line.y1)
    consider(line.y2)
  })
  input.boxes.forEach((box) => {
    consider(box.top)
    consider(box.bottom)
  })
  input.polylines.forEach((poly) => {
    poly.points.forEach((point) => consider(point.price))
  })
  input.labels.forEach((label) => {
    const yloc = resolveYloc(label.yloc)
    if (yloc === 'price') {
      consider(label.y)
      return
    }
    const xloc = resolveXloc(label.xloc)
    const index =
      xloc === 'bar_time'
        ? timeIndex.get(label.x)
        : Math.round(label.x + barIndexOffsetValue)
    if (index === undefined || index < 0 || index >= input.bars.length) return
    const bar = input.bars[index]
    consider(yloc === 'abovebar' ? bar.high : bar.low)
  })

  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  return { min, max }
}

export const hasPaneObjects = (input: PaneObjectsInput) =>
  input.bgcolors.some((color) => color !== null && color !== undefined) ||
  input.lines.length > 0 ||
  input.labels.length > 0 ||
  input.boxes.length > 0 ||
  input.polylines.length > 0 ||
  input.linefills.length > 0 ||
  input.tables.length > 0

export const samePaneInputRefs = (prev: PaneObjectsInput, next: PaneObjectsInput) =>
  prev.bars === next.bars &&
  prev.barIndexOffset === next.barIndexOffset &&
  prev.bgcolors === next.bgcolors &&
  prev.lines === next.lines &&
  prev.labels === next.labels &&
  prev.boxes === next.boxes &&
  prev.polylines === next.polylines &&
  prev.linefills === next.linefills &&
  prev.tables === next.tables
