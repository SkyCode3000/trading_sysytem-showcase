import type { DrawingUtils, IPrimitivePaneRenderer } from 'lightweight-charts'
import { recordChartPerf } from './perf'
import type { CanvasRenderingTarget2D } from './rendering'
import type { RenderData } from './objectsTypes'

export class PaneObjectsRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderData | null) {}

  drawBackground(target: CanvasRenderingTarget2D): void {
    const drawStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = this.getData()
    if (!data || data.bgRects.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      for (const rect of data.bgRects) {
        ctx.fillStyle = rect.color
        ctx.fillRect(rect.x - rect.width / 2, 0, rect.width, mediaSize.height)
      }
      ctx.restore()
    })
    if (drawStart > 0) {
      recordChartPerf('objects_draw_background_ms', performance.now() - drawStart)
    }
  }

  draw(target: CanvasRenderingTarget2D, utils?: DrawingUtils): void {
    const drawStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    const data = this.getData()
    if (!data) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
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

      for (const box of data.boxes) {
        const left = Math.min(box.x1, box.x2)
        const right = Math.max(box.x1, box.x2)
        const top = Math.min(box.y1, box.y2)
        const bottom = Math.max(box.y1, box.y2)
        if (box.fillColor) {
          ctx.fillStyle = box.fillColor
          ctx.fillRect(left, top, right - left, bottom - top)
        }
        if (box.borderColor && box.borderWidth > 0) {
          ctx.strokeStyle = box.borderColor
          ctx.lineWidth = box.borderWidth
          if (utils) utils.setLineStyle(ctx, box.borderStyle)
          ctx.strokeRect(left, top, right - left, bottom - top)
        }
        if (box.text && box.text.text) {
          ctx.fillStyle = box.text.color
          ctx.font = box.text.font
          ctx.textAlign = box.text.align
          ctx.textBaseline = box.text.baseline
          const padding = box.text.padding
          const textX =
            box.text.align === 'left'
              ? left + padding
              : box.text.align === 'right'
                ? right - padding
                : (left + right) / 2
          const textY =
            box.text.baseline === 'top'
              ? top + padding
              : box.text.baseline === 'bottom'
                ? bottom - padding
                : (top + bottom) / 2
          ctx.fillText(box.text.text, textX, textY)
        }
      }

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

      for (const line of data.lines) {
        ctx.beginPath()
        ctx.moveTo(line.x1, line.y1)
        ctx.lineTo(line.x2, line.y2)
        ctx.strokeStyle = line.color
        ctx.lineWidth = line.width
        if (utils) utils.setLineStyle(ctx, line.style)
        ctx.stroke()

        const drawArrow = (x: number, y: number, angle: number) => {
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

        if (line.arrowStart || line.arrowEnd) {
          const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1)
          if (line.arrowStart) {
            drawArrow(line.x1, line.y1, angle + Math.PI)
          }
          if (line.arrowEnd) {
            drawArrow(line.x2, line.y2, angle)
          }
        }
      }

      for (const label of data.labels) {
        if (!label.text) continue
        ctx.font = label.font
        const width = label.width
        const height = label.height
        const left = label.left
        const top = label.top

        ctx.fillStyle = label.bgColor
        const radius = 3
        ctx.beginPath()
        ctx.moveTo(left + radius, top)
        ctx.lineTo(left + width - radius, top)
        ctx.quadraticCurveTo(left + width, top, left + width, top + radius)
        ctx.lineTo(left + width, top + height - radius)
        ctx.quadraticCurveTo(left + width, top + height, left + width - radius, top + height)
        ctx.lineTo(left + radius, top + height)
        ctx.quadraticCurveTo(left, top + height, left, top + height - radius)
        ctx.lineTo(left, top + radius)
        ctx.quadraticCurveTo(left, top, left + radius, top)
        ctx.closePath()
        ctx.fill()

        if (label.pointerPoints) {
          ctx.beginPath()
          ctx.moveTo(label.pointerPoints[0], label.pointerPoints[1])
          ctx.lineTo(label.pointerPoints[2], label.pointerPoints[3])
          ctx.lineTo(label.pointerPoints[4], label.pointerPoints[5])
          ctx.closePath()
          ctx.fill()
        }

        ctx.fillStyle = label.textColor
        ctx.textAlign = label.align
        ctx.textBaseline = label.baseline
        ctx.fillText(label.text, label.textX, label.textY)
      }

      for (const table of data.tables) {
        const margin = 12
        let originX = margin
        let originY = margin
        switch (table.position) {
          case 1:
            originX = (mediaSize.width - table.totalWidth) / 2
            break
          case 2:
            originX = mediaSize.width - table.totalWidth - margin
            break
          case 3:
            originY = (mediaSize.height - table.totalHeight) / 2
            break
          case 4:
            originX = (mediaSize.width - table.totalWidth) / 2
            originY = (mediaSize.height - table.totalHeight) / 2
            break
          case 5:
            originX = mediaSize.width - table.totalWidth - margin
            originY = (mediaSize.height - table.totalHeight) / 2
            break
          case 6:
            originY = mediaSize.height - table.totalHeight - margin
            break
          case 7:
            originX = (mediaSize.width - table.totalWidth) / 2
            originY = mediaSize.height - table.totalHeight - margin
            break
          case 8:
            originX = mediaSize.width - table.totalWidth - margin
            originY = mediaSize.height - table.totalHeight - margin
            break
          default:
            break
        }

        if (table.bitmap) {
          ctx.drawImage(table.bitmap as CanvasImageSource, originX, originY)
          continue
        }

        if (table.bgcolor) {
          ctx.fillStyle = table.bgcolor
          ctx.fillRect(originX, originY, table.totalWidth, table.totalHeight)
        }

        if (table.frameColor && table.frameWidth > 0) {
          ctx.strokeStyle = table.frameColor
          ctx.lineWidth = table.frameWidth
          ctx.strokeRect(originX, originY, table.totalWidth, table.totalHeight)
        }

        let yCursor = originY
        for (let row = 0; row < table.rows; row += 1) {
          let xCursor = originX
          for (let col = 0; col < table.columns; col += 1) {
            const cellWidth = table.colWidths[col] || 0
            const cellHeight = table.rowHeights[row] || 0
            if (table.borderColor && table.borderWidth > 0) {
              ctx.strokeStyle = table.borderColor
              ctx.lineWidth = table.borderWidth
              ctx.strokeRect(xCursor, yCursor, cellWidth, cellHeight)
            }
            xCursor += cellWidth
          }
          yCursor += table.rowHeights[row] || 0
        }

        for (const cell of table.cells) {
          const cellX = originX + cell.x
          const cellY = originY + cell.y
          const cellWidth = cell.width
          const cellHeight = cell.height
          if (cell.bgColor) {
            ctx.fillStyle = cell.bgColor
            ctx.fillRect(cellX, cellY, cellWidth, cellHeight)
          }
          if (cell.text) {
            ctx.fillStyle = cell.textColor
            ctx.font = cell.font
            ctx.textAlign = cell.align
            ctx.textBaseline = cell.baseline
            const padding = 6
            const textX =
              cell.align === 'left'
                ? cellX + padding
                : cell.align === 'right'
                  ? cellX + cellWidth - padding
                  : cellX + cellWidth / 2
            const textY =
              cell.baseline === 'top'
                ? cellY + padding
                : cell.baseline === 'bottom'
                  ? cellY + cellHeight - padding
                  : cellY + cellHeight / 2
            ctx.fillText(cell.text, textX, textY)
          }
        }
      }

      ctx.restore()
    })
    if (drawStart > 0) {
      recordChartPerf('objects_draw_ms', performance.now() - drawStart)
    }
  }
}
