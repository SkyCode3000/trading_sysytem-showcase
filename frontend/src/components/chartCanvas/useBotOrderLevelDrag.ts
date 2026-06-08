import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { ChartCanvasRefs } from './useChartCanvasRefs'
import type { BotChartOrderLevel } from './types'

type ActiveOrderLevelDrag = {
  level: BotChartOrderLevel
  pointerId: number
  startX: number
  startY: number
  moved: boolean
  latestPrice: number | null
  latestY: number | null
}

type UseBotOrderLevelDragInput = {
  botOrderLevels?: BotChartOrderLevel[]
  chartRefs: ChartCanvasRefs
  formatPrice: (value: number) => string
  onCommit?: (levelId: string, price: number) => void
  outerRef: MutableRefObject<HTMLDivElement | null>
}

export function useBotOrderLevelDrag({
  botOrderLevels,
  chartRefs,
  formatPrice,
  onCommit,
  outerRef,
}: UseBotOrderLevelDragInput) {
  const dragLineRef = useRef<HTMLDivElement | null>(null)
  const dragBadgeRef = useRef<HTMLDivElement | null>(null)
  const activeDragRef = useRef<ActiveOrderLevelDrag | null>(null)
  const [draggingLevelId, setDraggingLevelId] = useState<string | null>(null)
  const [dragPreviewLevel, setDragPreviewLevel] = useState<BotChartOrderLevel | null>(null)

  const displayedBotOrderLevels =
    draggingLevelId && botOrderLevels
      ? botOrderLevels.filter((level) => level.id !== draggingLevelId)
      : botOrderLevels

  const priceFromPointer = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): number | null => {
      const root = outerRef.current
      const series = chartRefs.structureRef.current?.candleSeries
      if (!root || !series) return null
      const rect = root.getBoundingClientRect()
      const y = event.clientY - rect.top
      const price = series.coordinateToPrice(y)
      return typeof price === 'number' && Number.isFinite(price) ? price : null
    },
    [chartRefs.structureRef, outerRef],
  )

  const yFromPointer = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const root = outerRef.current
      if (!root) return null
      const rect = root.getBoundingClientRect()
      return event.clientY - rect.top
    },
    [outerRef],
  )

  const applyDragPreviewDom = useCallback(
    (level: BotChartOrderLevel, y: number, price: number) => {
      const root = outerRef.current
      const line = dragLineRef.current
      const badge = dragBadgeRef.current
      if (!root || !line || !badge || !Number.isFinite(y) || !Number.isFinite(price)) return
      const rect = root.getBoundingClientRect()
      const clampedY = Math.min(Math.max(y, 0), Math.max(0, rect.height))
      const priceText = formatPrice(price)
      line.style.transform = `translate3d(0, ${clampedY}px, 0)`
      badge.style.transform = `translate3d(0, ${clampedY}px, 0) translateY(-50%)`
      badge.textContent = `${level.label} ${level.orderType.toUpperCase()} ${priceText}`
    },
    [formatPrice, outerRef],
  )

  useEffect(() => {
    if (!dragPreviewLevel) return
    const active = activeDragRef.current
    if (!active || active.level.id !== dragPreviewLevel.id) return
    const y =
      active.latestY ??
      chartRefs.structureRef.current?.candleSeries.priceToCoordinate(dragPreviewLevel.price)
    const price = active.latestPrice ?? dragPreviewLevel.price
    if (typeof y === 'number') {
      applyDragPreviewDom(dragPreviewLevel, y, price)
    }
  }, [applyDragPreviewDom, chartRefs.structureRef, dragPreviewLevel])

  const previewOrderLevelPrice = useCallback(
    (levelId: string, price: number) => {
      const structure = chartRefs.structureRef.current
      if (!structure) return
      structure.botOrderLevelsPrimitive?.setPreviewPrice(levelId, price)
      for (const handle of structure.botOrderPriceLines) {
        if (handle.levelId === levelId) {
          handle.line.applyOptions({ price })
        }
      }
    },
    [chartRefs.structureRef],
  )

  const clearOrderLevelPreview = useCallback(
    (levelId: string) => {
      const structure = chartRefs.structureRef.current
      structure?.botOrderLevelsPrimitive?.clearPreview(levelId)
    },
    [chartRefs.structureRef],
  )

  const nearestLevel = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): BotChartOrderLevel | null => {
      const root = outerRef.current
      const series = chartRefs.structureRef.current?.candleSeries
      if (!root || !series || !botOrderLevels || botOrderLevels.length === 0) return null
      const rect = root.getBoundingClientRect()
      const pointerY = event.clientY - rect.top
      let nearest: { level: BotChartOrderLevel; distance: number } | null = null
      for (const level of botOrderLevels) {
        if (!level.editable || !Number.isFinite(level.price)) continue
        const y = series.priceToCoordinate(level.price)
        if (y === null) continue
        const distance = Math.abs(Number(y) - pointerY)
        if (distance <= 10 && (!nearest || distance < nearest.distance)) {
          nearest = { level, distance }
        }
      }
      return nearest?.level ?? null
    },
    [botOrderLevels, chartRefs.structureRef, outerRef],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const level = nearestLevel(event)
      if (!level) return
      const price = priceFromPointer(event) ?? level.price
      const y = yFromPointer(event)
      activeDragRef.current = {
        level,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
        latestPrice: price,
        latestY: y,
      }
      setDraggingLevelId(level.id)
      setDragPreviewLevel(level)
      if (y !== null) {
        window.requestAnimationFrame(() => {
          applyDragPreviewDom(level, y, price)
        })
      }
      event.currentTarget.setPointerCapture(event.pointerId)
      event.preventDefault()
      event.stopPropagation()
    },
    [applyDragPreviewDom, nearestLevel, priceFromPointer, yFromPointer],
  )

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = activeDragRef.current
      if (!active || active.pointerId !== event.pointerId) return
      const price = priceFromPointer(event)
      const y = yFromPointer(event)
      if (price !== null) {
        active.latestPrice = price
        if (Math.hypot(event.clientX - active.startX, event.clientY - active.startY) >= 3) {
          active.moved = true
        }
        previewOrderLevelPrice(active.level.id, price)
        if (y !== null) {
          active.latestY = y
          applyDragPreviewDom(active.level, y, price)
        }
      }
      event.preventDefault()
      event.stopPropagation()
    },
    [applyDragPreviewDom, previewOrderLevelPrice, priceFromPointer, yFromPointer],
  )

  const finishDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const active = activeDragRef.current
      if (!active || active.pointerId !== event.pointerId) return
      const price = active.latestPrice ?? priceFromPointer(event)
      activeDragRef.current = null
      setDraggingLevelId(null)
      setDragPreviewLevel(null)
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
      if (price !== null && active.moved) {
        onCommit?.(active.level.id, price)
      } else {
        clearOrderLevelPreview(active.level.id)
      }
      event.preventDefault()
      event.stopPropagation()
    },
    [clearOrderLevelPreview, onCommit, priceFromPointer],
  )

  return {
    displayedBotOrderLevels,
    dragBadgeRef,
    dragLineRef,
    dragPreviewLevel,
    draggingLevelId,
    finishDrag,
    handlePointerDown,
    handlePointerMove,
  }
}
