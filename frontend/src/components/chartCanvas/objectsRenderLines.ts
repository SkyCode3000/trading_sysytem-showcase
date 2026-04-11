import type { PaneObjectCoordinateContext } from './objectsCoordinates'
import type {
  PreparedLine,
  PreparedLineFill,
  RenderLine,
  RenderLineFill,
} from './objectsTypes'

export const buildRenderLines = (
  preparedLines: PreparedLine[],
  needsLineMap: boolean,
  context: PaneObjectCoordinateContext
) => {
  const lines: RenderLine[] = []
  const lineMap = needsLineMap ? new Map<number, RenderLine>() : null

  preparedLines.forEach((prepared) => {
    const line = prepared.source
    const x1 = context.resolveX(line.x1, prepared.xloc)
    const x2 = context.resolveX(line.x2, prepared.xloc)
    const y1 = context.resolvePrice(line.y1)
    const y2 = context.resolvePrice(line.y2)
    if (x1 === null || x2 === null || y1 === null || y2 === null) return

    let x1c = x1
    let y1c = y1
    let x2c = x2
    let y2c = y2

    const extend = prepared.extend
    if (extend !== 0 && x1 !== x2 && context.leftX !== null && context.rightX !== null) {
      const slope = (y2 - y1) / (x2 - x1)
      if (extend === 1 || extend === 3) {
        x1c = context.leftX
        y1c = y1 + slope * (context.leftX - x1)
      }
      if (extend === 2 || extend === 3) {
        x2c = context.rightX
        y2c = y1 + slope * (context.rightX - x1)
      }
    }

    const rendered: RenderLine = {
      id: line.id,
      x1: x1c,
      y1: y1c,
      x2: x2c,
      y2: y2c,
      color: prepared.color,
      width: prepared.width,
      style: prepared.style,
      arrowStart: prepared.arrowStart,
      arrowEnd: prepared.arrowEnd,
    }
    lines.push(rendered)
    lineMap?.set(line.id, rendered)
  })

  return { lines, lineMap }
}

export const buildRenderLineFills = (
  preparedLinefills: PreparedLineFill[],
  lineMap: Map<number, RenderLine> | null
): RenderLineFill[] => {
  if (!lineMap) return []

  const linefills: RenderLineFill[] = []
  preparedLinefills.forEach((prepared) => {
    const fill = prepared.source
    const line1 = lineMap.get(fill.line1)
    const line2 = lineMap.get(fill.line2)
    if (!line1 || !line2) return
    linefills.push({
      points1: [
        { x: line1.x1, y: line1.y1 },
        { x: line1.x2, y: line1.y2 },
      ],
      points2: [
        { x: line2.x1, y: line2.y1 },
        { x: line2.x2, y: line2.y2 },
      ],
      color: prepared.color,
    })
  })
  return linefills
}
