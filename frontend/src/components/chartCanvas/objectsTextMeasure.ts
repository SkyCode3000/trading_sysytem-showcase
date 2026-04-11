export type ObjectTextMeasureContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D
  | null

type ObjectTextMeasureResult = {
  context: ObjectTextMeasureContext
  size: { width: number; height: number }
}

const createTextMeasureContext = (): ObjectTextMeasureContext => {
  const canvas =
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(1, 1)
      : typeof document !== 'undefined'
        ? document.createElement('canvas')
        : null
  return canvas
    ? ((canvas.getContext('2d') as
        | CanvasRenderingContext2D
        | OffscreenCanvasRenderingContext2D
        | null) ?? null)
    : null
}

export const measureObjectTextWithCache = (
  currentContext: ObjectTextMeasureContext,
  font: string,
  text: string,
): ObjectTextMeasureResult => {
  const context = currentContext ?? createTextMeasureContext()
  if (!context) {
    return {
      context,
      size: { width: Math.max(12, text.length * 7), height: 16 },
    }
  }

  context.font = font
  const metrics = context.measureText(text)
  return {
    context,
    size: {
      width: metrics.width,
      height: metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent,
    },
  }
}
