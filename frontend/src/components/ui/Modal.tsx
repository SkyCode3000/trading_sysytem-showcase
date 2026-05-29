import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'
import { useResponsiveLayout } from '../../lib/responsiveLayout'

export type ModalMode = 'dialog' | 'drawer' | 'fullscreen' | 'auto'

type ModalProps = {
  open: boolean
  onClose: () => void
  children: ReactNode
  mode?: ModalMode
  title?: ReactNode
  description?: ReactNode
  headerActions?: ReactNode
  overlayClassName?: string
  panelClassName?: string
  contentClassName?: string
  ariaLabel?: string
  ariaLabelledBy?: string
  closeOnEscape?: boolean
  showCloseButton?: boolean
}

export default function Modal({
  open,
  onClose,
  children,
  mode = 'auto',
  title,
  description,
  headerActions,
  overlayClassName,
  panelClassName,
  contentClassName,
  ariaLabel,
  ariaLabelledBy,
  closeOnEscape = true,
  showCloseButton = false,
}: ModalProps) {
  const titleId = useId()
  const layout = useResponsiveLayout()
  const resolvedMode: Exclude<ModalMode, 'auto'> =
    mode === 'auto' ? (layout.isCompact ? 'fullscreen' : 'dialog') : mode
  const hasHeader = Boolean(title || description || headerActions || showCloseButton)
  const labelledBy = ariaLabelledBy ?? (title ? titleId : undefined)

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

  useEffect(() => {
    if (!open || typeof document === 'undefined') return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [open])

  if (!open) return null

  const modalNode = (
    <div
      className={cn(
        'fixed inset-0 z-50 flex bg-[hsl(var(--shadow)/0.6)] backdrop-blur-sm',
        resolvedMode === 'dialog' && 'items-center justify-center p-3 sm:p-5',
        resolvedMode === 'drawer' && 'items-stretch justify-end p-0',
        resolvedMode === 'fullscreen' && 'items-stretch justify-stretch p-0',
        overlayClassName
      )}
      onClick={onClose}
    >
      <div
        className={cn(
          'shell-panel relative flex min-h-0 flex-col overflow-hidden rounded-lg shadow-[0_24px_70px_hsl(var(--shadow)/0.32)]',
          resolvedMode === 'dialog' && 'max-h-[calc(100dvh-1.5rem)]',
          resolvedMode === 'drawer' && 'ml-auto h-[100dvh] w-[min(560px,100vw)] rounded-none',
          panelClassName,
          resolvedMode === 'fullscreen' && 'h-[100dvh] w-screen max-w-none rounded-none border-0'
        )}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={labelledBy}
      >
        {hasHeader ? (
          <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/60 px-4 py-3 sm:px-5">
            <div className="min-w-0">
              {title ? (
                <h2 id={titleId} className="truncate text-base font-semibold text-foreground">
                  {title}
                </h2>
              ) : null}
              {description ? (
                <p className="mt-1 text-sm leading-5 text-muted-foreground">{description}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {headerActions}
              {showCloseButton ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.58)] hover:text-foreground"
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        {hasHeader ? (
          <div className={cn('min-h-0 flex-1 overflow-hidden', contentClassName)}>
            {children}
          </div>
        ) : contentClassName ? (
          <div className={contentClassName}>{children}</div>
        ) : (
          children
        )}
      </div>
    </div>
  )

  if (typeof document === 'undefined') {
    return modalNode
  }

  return createPortal(modalNode, document.body)
}
