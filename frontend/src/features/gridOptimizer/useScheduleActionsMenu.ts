import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { OptimizerSchedule } from '../../lib/api'

const MENU_MARGIN = 8
const MENU_WIDTH = 176
const MENU_ESTIMATED_HEIGHT = 172

export function useScheduleActionsMenu(schedules: OptimizerSchedule[]) {
  const [menuScheduleId, setMenuScheduleId] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const triggerRefs = useRef(new Map<string, HTMLButtonElement>())
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null)

  const updateMenuPosition = useCallback((scheduleId: string) => {
    const trigger = triggerRefs.current.get(scheduleId)
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    let left = rect.right - MENU_WIDTH
    if (left < MENU_MARGIN) left = MENU_MARGIN
    if (left + MENU_WIDTH > window.innerWidth - MENU_MARGIN) {
      left = Math.max(MENU_MARGIN, window.innerWidth - MENU_MARGIN - MENU_WIDTH)
    }

    let top = rect.bottom + MENU_MARGIN
    if (top + MENU_ESTIMATED_HEIGHT > window.innerHeight - MENU_MARGIN) {
      top = Math.max(MENU_MARGIN, rect.top - MENU_ESTIMATED_HEIGHT - MENU_MARGIN)
    }

    setMenuPosition({ top, left })
  }, [])

  useEffect(() => {
    if (!menuScheduleId) return undefined
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      const trigger = triggerRefs.current.get(menuScheduleId)
      if (trigger?.contains(event.target as Node)) return
      setMenuScheduleId(null)
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuScheduleId(null)
    }
    const handleReposition = () => updateMenuPosition(menuScheduleId)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [menuScheduleId, updateMenuPosition])

  useLayoutEffect(() => {
    if (!menuScheduleId) return
    updateMenuPosition(menuScheduleId)
  }, [menuScheduleId, schedules, updateMenuPosition])

  useEffect(() => {
    if (schedules.length === 0 && menuScheduleId) {
      setMenuScheduleId(null)
      setMenuPosition(null)
    }
  }, [menuScheduleId, schedules.length])

  const toggleMenu = useCallback(
    (scheduleId: string) => {
      setMenuScheduleId((current) => {
        if (current === scheduleId) {
          setMenuPosition(null)
          return null
        }
        window.setTimeout(() => updateMenuPosition(scheduleId), 0)
        return scheduleId
      })
    },
    [updateMenuPosition],
  )

  const closeMenu = useCallback(() => {
    setMenuScheduleId(null)
    setMenuPosition(null)
  }, [])

  return {
    menuScheduleId,
    menuRef,
    triggerRefs,
    menuPosition,
    toggleMenu,
    closeMenu,
  }
}
