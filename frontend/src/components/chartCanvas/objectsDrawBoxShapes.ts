import type { DrawingUtils } from 'lightweight-charts'
import type { RenderData } from './objectsTypes'

export const wrapBoxTextLines = (
  text: string,
  maxWidth: number,
  measureText: (value: string) => number
): string[] => {
  if (maxWidth <= 0) return []
  const lines: string[] = []
  text.split(/\r?\n/).forEach((sourceLine) => {
    const words = sourceLine.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      return
    }
    let line = ''
    words.forEach((word) => {
      const candidate = line ? `${line} ${word}` : word
      if (!line || measureText(candidate) <= maxWidth) {
        line = candidate
        return
      }
      lines.push(line)
      line = word
    })
    lines.push(line)
  })
  return lines
}

const textBlockTop = (
  baseline: CanvasTextBaseline,
  top: number,
  bottom: number,
  padding: number,
  lineHeight: number,
  lineCount: number
) => {
  if (baseline === 'top') return top + padding
  if (baseline === 'bottom') return bottom - padding - lineHeight * lineCount
  return (top + bottom - lineHeight * lineCount) / 2
}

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
      if (!box.text.wrap) {
        ctx.fillText(box.text.text, textX, textY)
        continue
      }
      const maxTextWidth = Math.max(0, right - left - padding * 2)
      const lines = wrapBoxTextLines(
        box.text.text,
        maxTextWidth,
        (value) => ctx.measureText(value).width
      )
      const fontSizeMatch = box.text.font.match(/(\d+(?:\.\d+)?)px/)
      const fontSize = fontSizeMatch ? Number(fontSizeMatch[1]) : 12
      const lineHeight = Math.max(fontSize + 2, Math.round(fontSize * 1.2))
      const startY = textBlockTop(
        box.text.baseline,
        top,
        bottom,
        padding,
        lineHeight,
        lines.length
      )
      ctx.save()
      ctx.beginPath()
      ctx.rect(left, top, right - left, bottom - top)
      ctx.clip()
      ctx.textBaseline = 'top'
      lines.forEach((line, index) => {
        ctx.fillText(line, textX, startY + index * lineHeight)
      })
      ctx.restore()
    }
  }
}
