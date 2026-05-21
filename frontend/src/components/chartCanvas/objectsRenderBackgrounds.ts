import type { PaneObjectCoordinateContext } from './objectsCoordinates'
import type { PaneObjectsInput, RenderBgRect } from './objectsTypes'

export const buildRenderBgRects = (
  input: PaneObjectsInput,
  preparedBgcolors: (string | null)[],
  context: PaneObjectCoordinateContext
): RenderBgRect[] => {
  const bgRects: RenderBgRect[] = []
  preparedBgcolors.forEach((color, index) => {
    if (color === null || color === undefined) return
    const shiftedIndex = index + context.barIndexOffsetValue
    if (shiftedIndex < 0 || shiftedIndex >= input.bars.length) return
    const time = input.bars[shiftedIndex]?.time
    if (time === undefined) return
    const x = context.resolveTimeMsX(time, context.barTimestamps[shiftedIndex])
    if (x === null) return
    const prevX =
      shiftedIndex > 0
        ? context.resolveTimeMsX(
            input.bars[shiftedIndex - 1].time,
            context.barTimestamps[shiftedIndex - 1]
          )
        : null
    const nextX =
      shiftedIndex < input.bars.length - 1
        ? context.resolveTimeMsX(
            input.bars[shiftedIndex + 1].time,
            context.barTimestamps[shiftedIndex + 1]
          )
        : null
    const fallbackHalfWidth = context.barSpacing / 2
    const left = prevX === null ? x - fallbackHalfWidth : (prevX + x) / 2
    const right = nextX === null ? x + fallbackHalfWidth : (x + nextX) / 2
    if (!Number.isFinite(left) || !Number.isFinite(right) || right <= left) return
    const previous = bgRects[bgRects.length - 1]
    if (previous && previous.color === color && Math.abs(previous.right - left) <= 0.5) {
      previous.right = right
      return
    }
    bgRects.push({ left, right, color })
  })
  return bgRects
}
