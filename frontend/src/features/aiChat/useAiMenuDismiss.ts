import { useEffect } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'

interface UseAiMenuDismissArgs {
  convDropdownOpen: boolean
  convDropdownRef: RefObject<HTMLDivElement>
  setConvDropdownOpen: Dispatch<SetStateAction<boolean>>
}

export function useAiMenuDismiss({
  convDropdownOpen,
  convDropdownRef,
  setConvDropdownOpen,
}: UseAiMenuDismissArgs) {
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (convDropdownRef.current && !convDropdownRef.current.contains(event.target as Node)) {
        setConvDropdownOpen(false)
      }
    }

    if (convDropdownOpen) {
      document.addEventListener('mousedown', handleMouseDown)
    }
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [convDropdownOpen, convDropdownRef, setConvDropdownOpen])
}
