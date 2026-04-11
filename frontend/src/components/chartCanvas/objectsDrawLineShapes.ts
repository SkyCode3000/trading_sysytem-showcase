import type { DrawingUtils } from 'lightweight-charts'
import type { RenderData, RenderLine } from './objectsTypes'

const drawArrow = (
  ctx: CanvasRenderingContext2D,
  line: RenderLine,
  x: number,
  y: number,
  angle: number
) => {
  const size = Math.max(6, line.width * 3)
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-size, size / 2)
  ctx.lineTo(-size, -size / 2)
  ctx.closePath()
  ctx.fillStyle = line.color
  ctx.fill()
  ctx.restore()
}

export const drawObjectLineFills = (ctx: CanvasRenderingContext2D, data: RenderData) => {
  for (const fill of data.linefills) {
    if (fill.points1.length < 2 || fill.points2.length < 2) continue
    ctx.beginPath()
    if (fill.points1.length === 2 && fill.points2.length === 2) {
      ctx.moveTo(fill.points1[0].x, fill.points1[0].y)
      ctx.lineTo(fill.points1[1].x, fill.points1[1].y)
      ctx.lineTo(fill.points2[1].x, fill.points2[1].y)
      ctx.lineTo(fill.points2[0].x, fill.points2[0].y)
      ctx.closePath()
    } else {
      fill.points1.forEach((point, idx) => {
        if (idx === 0) ctx.moveTo(point.x, point.y)
        else ctx.lineTo(point.x, point.y)
      })
      for (let i = fill.points2.length - 1; i >= 0; i -= 1) {
        const point = fill.points2[i]
        ctx.lineTo(point.x, point.y)
      }
      ctx.closePath()
    }
    ctx.fillStyle = fill.color
    ctx.fill()
  }
}

export const drawObjectLines = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  utils?: DrawingUtils
) => {
  for (const line of data.lines) {
    ctx.beginPath()
    ctx.moveTo(line.x1, line.y1)
    ctx.lineTo(line.x2, line.y2)
    ctx.strokeStyle = line.color
    ctx.lineWidth = line.width
    if (utils) utils.setLineStyle(ctx, line.style)
    ctx.stroke()

    if (line.arrowStart || line.arrowEnd) {
      const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1)
      if (line.arrowStart) {
        drawArrow(ctx, line, line.x1, line.y1, angle + Math.PI)
      }
      if (line.arrowEnd) {
        drawArrow(ctx, line, line.x2, line.y2, angle)
      }
    }
  }
}
