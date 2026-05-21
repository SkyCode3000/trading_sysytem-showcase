import type { ObjectLabelStyle } from './helpers'
import type { RenderData, RenderLabel } from './objectsTypes'

const BOX_STYLES = new Set<ObjectLabelStyle>([
  'labelUp',
  'labelDown',
  'labelLeft',
  'labelRight',
  'labelLowerLeft',
  'labelLowerRight',
  'labelUpperLeft',
  'labelUpperRight',
  'labelCenter',
])

const MARKER_STYLES = new Set<ObjectLabelStyle>([
  'xCross',
  'cross',
  'triangleUp',
  'triangleDown',
  'flag',
  'circle',
  'arrowUp',
  'arrowDown',
  'square',
  'diamond',
])

const isDownMarkerStyle = (style: ObjectLabelStyle): boolean =>
  style === 'triangleDown' || style === 'arrowDown'

const drawTextLines = (
  ctx: CanvasRenderingContext2D,
  label: RenderLabel,
  x: number,
  y: number,
  outline: boolean = false,
) => {
  if (label.lines.length === 0) return
  const firstY = y - ((label.lines.length - 1) * label.lineHeight) / 2
  ctx.font = label.font
  ctx.textAlign = outline ? 'center' : label.align
  ctx.textBaseline = label.baseline
  ctx.lineJoin = 'round'
  if (outline) {
    ctx.lineWidth = Math.max(2, Math.round(label.fontSize / 3))
    ctx.strokeStyle = label.bgColor
  }
  ctx.fillStyle = label.textColor
  label.lines.forEach((line, index) => {
    const lineY = firstY + index * label.lineHeight
    if (outline) ctx.strokeText(line, x, lineY)
    ctx.fillText(line, x, lineY)
  })
}

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
) => {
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
}

const drawMarkerShape = (ctx: CanvasRenderingContext2D, label: RenderLabel) => {
  const x = label.markerX
  const y = label.markerY
  const size = label.markerSize
  const half = size / 2
  ctx.fillStyle = label.bgColor
  ctx.strokeStyle = label.bgColor
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'

  switch (label.style) {
    case 'circle':
      ctx.beginPath()
      ctx.arc(x, y, half, 0, Math.PI * 2)
      ctx.fill()
      break
    case 'square':
      ctx.fillRect(x - half, y - half, size, size)
      break
    case 'diamond':
      ctx.beginPath()
      ctx.moveTo(x, y - half)
      ctx.lineTo(x + half, y)
      ctx.lineTo(x, y + half)
      ctx.lineTo(x - half, y)
      ctx.closePath()
      ctx.fill()
      break
    case 'triangleUp':
      ctx.beginPath()
      ctx.moveTo(x, y - half)
      ctx.lineTo(x + half, y + half)
      ctx.lineTo(x - half, y + half)
      ctx.closePath()
      ctx.fill()
      break
    case 'triangleDown':
      ctx.beginPath()
      ctx.moveTo(x, y + half)
      ctx.lineTo(x + half, y - half)
      ctx.lineTo(x - half, y - half)
      ctx.closePath()
      ctx.fill()
      break
    case 'arrowUp':
      ctx.lineWidth = Math.max(1, Math.round(size / 5))
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(x, y + half)
      ctx.lineTo(x, y - half)
      ctx.moveTo(x, y - half)
      ctx.lineTo(x - half * 0.65, y - half * 0.25)
      ctx.moveTo(x, y - half)
      ctx.lineTo(x + half * 0.65, y - half * 0.25)
      ctx.stroke()
      break
    case 'arrowDown':
      ctx.lineWidth = Math.max(1, Math.round(size / 5))
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(x, y - half)
      ctx.lineTo(x, y + half)
      ctx.moveTo(x, y + half)
      ctx.lineTo(x - half * 0.65, y + half * 0.25)
      ctx.moveTo(x, y + half)
      ctx.lineTo(x + half * 0.65, y + half * 0.25)
      ctx.stroke()
      break
    case 'flag': {
      const poleX = x - half * 0.45
      ctx.lineWidth = Math.max(1, Math.round(size / 6))
      ctx.beginPath()
      ctx.moveTo(poleX, y + half)
      ctx.lineTo(poleX, y - half)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(poleX, y - half)
      ctx.lineTo(x + half, y - half * 0.65)
      ctx.lineTo(poleX, y - half * 0.1)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'cross':
      ctx.lineWidth = Math.max(1, Math.round(size / 3))
      ctx.beginPath()
      ctx.moveTo(x - half, y)
      ctx.lineTo(x + half, y)
      ctx.moveTo(x, y - half)
      ctx.lineTo(x, y + half)
      ctx.stroke()
      break
    case 'xCross':
      ctx.lineWidth = Math.max(1, Math.round(size / 3))
      ctx.beginPath()
      ctx.moveTo(x - half, y - half)
      ctx.lineTo(x + half, y + half)
      ctx.moveTo(x + half, y - half)
      ctx.lineTo(x - half, y + half)
      ctx.stroke()
      break
    default:
      break
  }
}

export const drawObjectLabels = (ctx: CanvasRenderingContext2D, data: RenderData) => {
  for (const label of data.labels) {
    if (BOX_STYLES.has(label.style)) {
      ctx.fillStyle = label.bgColor
      drawRoundedRect(ctx, label.left, label.top, label.width, label.height)
      if (label.pointerPoints) {
        ctx.beginPath()
        ctx.moveTo(label.pointerPoints[0], label.pointerPoints[1])
        ctx.lineTo(label.pointerPoints[2], label.pointerPoints[3])
        ctx.lineTo(label.pointerPoints[4], label.pointerPoints[5])
        ctx.closePath()
        ctx.fill()
      }
      drawTextLines(ctx, label, label.textX, label.textY)
      continue
    }

    if (MARKER_STYLES.has(label.style)) {
      drawMarkerShape(ctx, label)
      const direction = isDownMarkerStyle(label.style) ? -1 : 1
      drawTextLines(
        ctx,
        label,
        label.markerX,
        label.markerY + direction * (label.markerSize / 2 + label.fontSize)
      )
      continue
    }

    if (label.style === 'textOutline') {
      drawTextLines(ctx, label, label.markerX, label.markerY, true)
      continue
    }

    drawTextLines(ctx, label, label.markerX, label.markerY)
  }
}
