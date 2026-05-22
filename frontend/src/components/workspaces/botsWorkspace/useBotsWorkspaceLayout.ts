import { useCallback, useEffect, useRef, useState } from 'react'
import { readUserSettings, updateUserSettings } from '../../../lib/userSettings'

const getMaxInspectorHeight = () => {
  if (typeof window === 'undefined') return 520
  return Math.max(260, Math.min(560, window.innerHeight - 430))
}

const clampInspectorHeight = (value: number) =>
  Math.max(220, Math.min(getMaxInspectorHeight(), value))

const initialSettings = readUserSettings().botsWorkspace

export default function useBotsWorkspaceLayout() {
  const [inspectorHeight, setInspectorHeight] = useState(() =>
    typeof initialSettings?.inspectorHeight === 'number'
      ? clampInspectorHeight(initialSettings.inspectorHeight)
      : 300,
  )
  const isDraggingInspector = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingInspectorHeightRef = useRef<number | null>(null)

  const scheduleInspectorHeight = useCallback((height: number) => {
    pendingInspectorHeightRef.current = height
    if (rafRef.current !== null) return
    rafRef.current = window.requestAnimationFrame(() => {
      if (pendingInspectorHeightRef.current !== null) {
        setInspectorHeight(pendingInspectorHeightRef.current)
        pendingInspectorHeightRef.current = null
      }
      rafRef.current = null
    })
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const syncBounds = () => setInspectorHeight((current) => clampInspectorHeight(current))
    syncBounds()
    window.addEventListener('resize', syncBounds)
    return () => window.removeEventListener('resize', syncBounds)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      updateUserSettings({
        botsWorkspace: {
          inspectorHeight,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [inspectorHeight])

  const handleMouseMove = useCallback(
    (event: MouseEvent) => {
      if (!isDraggingInspector.current) return
      scheduleInspectorHeight(clampInspectorHeight(window.innerHeight - event.clientY - 18))
    },
    [scheduleInspectorHeight],
  )

  const handleMouseUp = useCallback(() => {
    isDraggingInspector.current = false
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [handleMouseMove])

  const startInspectorDrag = useCallback(() => {
    isDraggingInspector.current = true
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
  }, [handleMouseMove, handleMouseUp])

  return {
    inspectorHeight,
    startInspectorDrag,
  }
}
