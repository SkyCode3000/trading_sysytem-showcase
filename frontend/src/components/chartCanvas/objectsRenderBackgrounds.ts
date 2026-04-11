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
    bgRects.push({
      x,
      width: context.barSpacing,
      color,
    })
  })
  return bgRects
}
