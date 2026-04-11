import { useCallback, useEffect, useRef, useState } from 'react'

export function useRunActionsMenu() {
  const [menuRunId, setMenuRunId] = useState<string | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuRunId) return undefined

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      setMenuRunId(null)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuRunId(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuRunId])

  const toggleMenuRunId = useCallback((runId: string) => {
    setMenuRunId((current) => (current === runId ? null : runId))
  }, [])

  const closeMenu = useCallback(() => {
    setMenuRunId(null)
  }, [])

  return {
    menuRunId,
    menuRef,
    toggleMenuRunId,
    closeMenu,
  }
}
