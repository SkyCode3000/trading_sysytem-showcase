import type { PaneObjectCoordinateContext } from './objectsCoordinates'
import type { PreparedBox, RenderBox } from './objectsTypes'

export const buildRenderBoxes = (
  preparedBoxes: PreparedBox[],
  context: PaneObjectCoordinateContext
): RenderBox[] => {
  const boxes: RenderBox[] = []
  preparedBoxes.forEach((prepared) => {
    const box = prepared.source
    const x1 = context.resolveX(box.left, prepared.xloc)
    const x2 = context.resolveX(box.right, prepared.xloc)
    const y1 = context.resolvePrice(box.top)
    const y2 = context.resolvePrice(box.bottom)
    if (x1 === null || x2 === null || y1 === null || y2 === null) return

    let left = x1
    let right = x2
    const extend = prepared.extend
    if (extend !== 0 && context.leftX !== null && context.rightX !== null) {
      if (extend === 1 || extend === 3) left = context.leftX
      if (extend === 2 || extend === 3) right = context.rightX
    }

    boxes.push({
      x1: left,
      y1,
      x2: right,
      y2,
      fillColor: prepared.fillColor,
      borderColor: prepared.borderColor,
      borderWidth: prepared.borderWidth,
      borderStyle: prepared.borderStyle,
      text: prepared.text,
    })
  })
  return boxes
}
