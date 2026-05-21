import { useMemo } from 'react'
import type { OhlcvBar } from '../../store/appStore'
import { estimateLogicalIndexForTimeMs } from './objectTimeScale'
import type { SafeResult } from './safeResult'

type UseFutureRightReserveArgs = {
  bars: OhlcvBar[]
  barIndexOffset?: number
  safeResult: SafeResult
}

export const useFutureRightReserve = ({
  bars,
  barIndexOffset,
  safeResult,
}: UseFutureRightReserveArgs) =>
  useMemo(() => {
    const barsLength = bars.length
    const lastIndex = barsLength - 1
    if (lastIndex < 0) return 0
    const offset = barIndexOffset ?? 0
    const barTimestamps = bars.map((bar) => bar.time)
    let reserve = 0
    const consider = (value?: number | null) => {
      if (!Number.isFinite(value)) return
      reserve = Math.max(reserve, Math.ceil((value as number) + offset - lastIndex))
    }
    const considerTime = (value?: number | null) => {
      if (!Number.isFinite(value)) return
      const logical = estimateLogicalIndexForTimeMs(value as number, barTimestamps)
      if (logical === null) return
      reserve = Math.max(reserve, Math.ceil(logical - lastIndex))
    }

    ;(safeResult.plotDefinitions ?? []).forEach((plot) => {
      if (plot.offset > 0) reserve = Math.max(reserve, Math.ceil(plot.offset))
    })
    ;(safeResult.lines ?? []).forEach((line) => {
      if (line.xloc !== 'bar_time') {
        consider(line.x1)
        consider(line.x2)
      } else {
        considerTime(line.x1)
        considerTime(line.x2)
      }
    })
    ;(safeResult.labels ?? []).forEach((label) => {
      if (label.xloc !== 'bar_time') consider(label.x)
      else considerTime(label.x)
    })
    ;(safeResult.boxes ?? []).forEach((box) => {
      if (box.xloc !== 'bar_time') {
        consider(box.left)
        consider(box.right)
      } else {
        considerTime(box.left)
        considerTime(box.right)
      }
    })
    ;(safeResult.polylines ?? []).forEach((poly) => {
      if (poly.xloc !== 'bar_time') {
        poly.points.forEach((point) => consider(point.index))
      } else {
        poly.points.forEach((point) => considerTime(point.time))
      }
    })

    return Math.max(0, reserve)
  }, [bars, barIndexOffset, safeResult])
