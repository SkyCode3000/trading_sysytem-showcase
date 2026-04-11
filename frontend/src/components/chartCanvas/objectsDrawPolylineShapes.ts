import type { DrawingUtils } from 'lightweight-charts'
import type { RenderData } from './objectsTypes'

export const drawObjectPolylines = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  utils?: DrawingUtils
) => {
  for (const poly of data.polylines) {
    if (poly.points.length < 2) continue
    ctx.beginPath()
    poly.points.forEach((point, idx) => {
      if (idx === 0) ctx.moveTo(point.x, point.y)
      else ctx.lineTo(point.x, point.y)
    })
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
