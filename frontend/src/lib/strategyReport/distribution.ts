import { clamp } from './math'
import type { DistributionBucket } from './types'

export const buildDistributionBuckets = (values: number[]) => {
  if (values.length === 0) return [] as DistributionBucket[]
  const maxAbs = Math.max(5, ...values.map((value) => Math.abs(value)))
  const bucketCount = 10
  const start = -maxAbs
  const step = (maxAbs * 2) / bucketCount
  const buckets = Array.from({ length: bucketCount }, (_, index) => {
    const from = start + index * step
    const to = from + step
    return {
      from,
      to,
      label: `${from.toFixed(0)}%`,
      lossCount: 0,
      profitCount: 0,
    }
  })

  values.forEach((value) => {
    const bucketIndex = clamp(Math.floor((value - start) / step), 0, bucketCount - 1)
    if (value >= 0) {
      buckets[bucketIndex].profitCount += 1
    } else {
      buckets[bucketIndex].lossCount += 1
    }
  })

  return buckets
}
