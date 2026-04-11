import type { RenderData } from './objectsTypes'

export const drawObjectLabels = (ctx: CanvasRenderingContext2D, data: RenderData) => {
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
}
