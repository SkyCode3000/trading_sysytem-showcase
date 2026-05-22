import { isNaF64, isNaI64 } from './helpers'
import type { PaneObjectCoordinateContext } from './objectsCoordinates'
import type { PreparedPolyline, RenderPolyline } from './objectsTypes'

export const buildRenderPolylines = (
  preparedPolylines: PreparedPolyline[],
  context: PaneObjectCoordinateContext
): RenderPolyline[] => {
  const polylines: RenderPolyline[] = []
  preparedPolylines.forEach((prepared) => {
    const poly = prepared.source
    const points: { x: number; y: number }[] = []
    poly.points.forEach((point) => {
      const xValue = prepared.xloc === 'bar_time' ? point.time : point.index
      if (isNaI64(xValue) || isNaF64(point.price)) return
      const x = context.resolveX(xValue, prepared.xloc)
      const y = context.resolvePrice(point.price)
      if (x === null || y === null) return
      points.push({ x, y })
    })
    if (points.length < 2) return
    polylines.push({
      points,
      lineColor: prepared.lineColor,
      lineWidth: prepared.lineWidth,
      lineStyle: prepared.lineStyle,
      fillColor: prepared.fillColor,
      closed: prepared.closed,
      curved: prepared.curved,
    })
  })
  return polylines
}
