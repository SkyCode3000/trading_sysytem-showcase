import { useEffect, useRef, useState } from 'react'

const MIN_SVG_WIDTH = 320

export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))

const niceStep = (rawStep: number) => {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalized = rawStep / magnitude
  if (normalized <= 1) return magnitude
  if (normalized <= 2) return 2 * magnitude
  if (normalized <= 5) return 5 * magnitude
  return 10 * magnitude
}

export const buildNiceScale = (values: number[], desiredTickCount = 5) => {
  const finiteValues = values.filter((value) => Number.isFinite(value))
  const rawMin = finiteValues.length ? Math.min(...finiteValues, 0) : -5
  const rawMax = finiteValues.length ? Math.max(...finiteValues, 0) : 5
  const span = Math.max(1, rawMax - rawMin)
  const padding = span * 0.08
  const min = rawMin - padding
  const max = rawMax + padding
  const step = niceStep((max - min) / Math.max(2, desiredTickCount - 1))
  const niceMin = Math.floor(min / step) * step
  const niceMax = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = niceMin; value <= niceMax + step * 0.5; value += step) {
    ticks.push(Number(value.toFixed(10)))
  }
  return {
    min: niceMin,
    max: niceMax,
    ticks,
  }
}

export function useResponsiveSvgWidth(fallbackWidth: number) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(fallbackWidth)

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    const updateWidth = (nextWidth: number) => {
      if (!Number.isFinite(nextWidth) || nextWidth <= 0) return
      setWidth(Math.max(MIN_SVG_WIDTH, Math.round(nextWidth)))
    }

    updateWidth(element.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      updateWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [fallbackWidth])

  return { containerRef, width }
}
