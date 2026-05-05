import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

type GridOptimizerBuilderModalFrameProps = {
  children: ReactNode
  onClose: () => void
  symbolModal: ReactNode
}

export default function GridOptimizerBuilderModalFrame({
  children,
  onClose,
  symbolModal,
}: GridOptimizerBuilderModalFrameProps) {
  return createPortal(
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6"
        onClick={onClose}
      >
        <div className="w-[min(1100px,96vw)] max-h-[92vh]" onClick={(event) => event.stopPropagation()}>
          {children}
        </div>
      </div>
      {symbolModal}
    </>,
    document.body,
  )
}
