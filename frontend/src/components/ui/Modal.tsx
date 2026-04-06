import type { ReactNode } from 'react'
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'

type ModalProps = {
  open: boolean
  onClose: () => void
  children: ReactNode
  overlayClassName?: string
  panelClassName?: string
  ariaLabel?: string
  ariaLabelledBy?: string
  closeOnEscape?: boolean
}

export default function Modal({
  open,
  onClose,
  children,
  overlayClassName,
  panelClassName,
  ariaLabel,
  ariaLabelledBy,
  closeOnEscape = true,
}: ModalProps) {
  useEffect(() => {
    if (!open || !closeOnEscape) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, closeOnEscape, onClose])

  if (!open) return null

  const modalNode = (
    <div
      className={cn(
        'fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.6)]',
        overlayClassName
      )}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
    >
      <div
        className={cn(
          'rounded-lg border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl',
          panelClassName
        )}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )

  if (typeof document === 'undefined') {
    return modalNode
  }

  return createPortal(modalNode, document.body)
}
