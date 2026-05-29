import { useEffect, useMemo, useRef, useState } from 'react'

export function useVirtualRows<T>(items: T[], rowHeight: number, overscan = 8) {
  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)

  useEffect(() => {
    const element = listRef.current
    if (!element) return

    const syncViewport = () => {
      setViewportHeight(element.clientHeight)
      setScrollTop(element.scrollTop)
    }
    syncViewport()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncViewport)
    observer.observe(element)
    return () => observer.disconnect()
  }, [items.length])

  const virtual = useMemo(() => {
    const safeRowHeight = Math.max(1, rowHeight)
    const totalHeight = items.length * safeRowHeight
    const startIndex = Math.max(0, Math.floor(scrollTop / safeRowHeight) - overscan)
    const endIndex = Math.min(
      items.length,
      Math.ceil((scrollTop + viewportHeight) / safeRowHeight) + overscan,
    )
    const visible = items.slice(startIndex, endIndex)
    const topPadding = startIndex * safeRowHeight
    const bottomPadding = Math.max(0, totalHeight - topPadding - visible.length * safeRowHeight)
    return {
      bottomPadding,
      endIndex,
      startIndex,
      topPadding,
      totalHeight,
      visible,
    }
  }, [items, overscan, rowHeight, scrollTop, viewportHeight])

  return {
    listRef,
    setScrollTop,
    viewportHeight,
    ...virtual,
  }
}
