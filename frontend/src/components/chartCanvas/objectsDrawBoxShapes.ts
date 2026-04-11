import type { DrawingUtils } from 'lightweight-charts'
import type { RenderData } from './objectsTypes'

export const drawObjectBoxes = (
  ctx: CanvasRenderingContext2D,
  data: RenderData,
  utils?: DrawingUtils
) => {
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
}
