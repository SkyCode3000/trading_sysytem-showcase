import type { DrawingUtils } from 'lightweight-charts'
import type { RenderData } from './objectsTypes'

const drawPolylinePath = (
  ctx: CanvasRenderingContext2D,
  points: { x: number; y: number }[],
  curved: boolean
) => {
  ctx.moveTo(points[0].x, points[0].y)
  if (!curved || points.length < 3) {
    for (let index = 1; index < points.length; index += 1) {
      ctx.lineTo(points[index].x, points[index].y)
    }
    return
  }

  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index]
    const next = points[index + 1]
    ctx.quadraticCurveTo(
      point.x,
      point.y,
      (point.x + next.x) / 2,
      (point.y + next.y) / 2
    )
  }
  const last = points[points.length - 1]
  ctx.lineTo(last.x, last.y)
}

export const drawObjectPolylines = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  utils?: DrawingUtils
) => {
  for (const poly of data.polylines) {
    if (poly.points.length < 2) continue
    ctx.beginPath()
    drawPolylinePath(ctx, poly.points, poly.curved)
    if (poly.closed) {
      ctx.closePath()
    }
    if (poly.fillColor && poly.closed) {
      ctx.fillStyle = poly.fillColor
      ctx.fill()
    }
    ctx.strokeStyle = poly.lineColor
    ctx.lineWidth = poly.lineWidth
    if (utils) utils.setLineStyle(ctx, poly.lineStyle)
    ctx.stroke()
  }
}
