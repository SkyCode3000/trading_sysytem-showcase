import { useMemo } from 'react'
import type { SafeResult } from './safeResult'

type UseFutureRightReserveArgs = {
  barsLength: number
  barIndexOffset?: number
  safeResult: SafeResult
}

export const useFutureRightReserve = ({
  barsLength,
  barIndexOffset,
  safeResult,
}: UseFutureRightReserveArgs) =>
  useMemo(() => {
    const lastIndex = barsLength - 1
    if (lastIndex < 0) return 0
    const offset = barIndexOffset ?? 0
    let reserve = 0
    const consider = (value?: number | null) => {
      if (!Number.isFinite(value)) return
      reserve = Math.max(reserve, Math.ceil((value as number) + offset - lastIndex))
    }

    ;(safeResult.plotDefinitions ?? []).forEach((plot) => {
      if (plot.offset > 0) reserve = Math.max(reserve, Math.ceil(plot.offset))
    })
    ;(safeResult.lines ?? []).forEach((line) => {
      if (line.xloc !== 'bar_time') {
        consider(line.x1)
        consider(line.x2)
      }
    })
    ;(safeResult.labels ?? []).forEach((label) => {
      if (label.xloc !== 'bar_time') consider(label.x)
    })
    ;(safeResult.boxes ?? []).forEach((box) => {
      if (box.xloc !== 'bar_time') {
        consider(box.left)
        consider(box.right)
      }
    })
    ;(safeResult.polylines ?? []).forEach((poly) => {
      if (poly.xloc !== 'bar_time') {
        poly.points.forEach((point) => consider(point.index))
      }
    })

    return Math.max(0, reserve)
  }, [barsLength, barIndexOffset, safeResult])
