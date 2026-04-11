import { useEffect } from 'react'
import type { Dispatch, RefObject, SetStateAction } from 'react'

interface UseAiMenuDismissArgs {
  convDropdownOpen: boolean
  convDropdownRef: RefObject<HTMLDivElement>
  modelMenuOpen: boolean
  modelMenuRef: RefObject<HTMLDivElement>
  setConvDropdownOpen: Dispatch<SetStateAction<boolean>>
  setModelMenuOpen: Dispatch<SetStateAction<boolean>>
}

export function useAiMenuDismiss({
  convDropdownOpen,
  convDropdownRef,
  modelMenuOpen,
  modelMenuRef,
  setConvDropdownOpen,
  setModelMenuOpen,
}: UseAiMenuDismissArgs) {
  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target as Node)) {
        setModelMenuOpen(false)
      }
      if (convDropdownRef.current && !convDropdownRef.current.contains(event.target as Node)) {
        setConvDropdownOpen(false)
      }
    }

    if (modelMenuOpen || convDropdownOpen) {
      document.addEventListener('mousedown', handleMouseDown)
    }
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [
    convDropdownOpen,
    convDropdownRef,
    modelMenuOpen,
    modelMenuRef,
    setConvDropdownOpen,
    setModelMenuOpen,
  ])
}
