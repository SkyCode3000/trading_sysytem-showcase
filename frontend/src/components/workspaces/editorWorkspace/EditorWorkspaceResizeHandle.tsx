import { cn } from '../../../lib/cn'

type EditorWorkspaceResizeHandleProps = {
  direction: 'row' | 'col'
  onMouseDown: () => void
  hidden?: boolean
}

export default function EditorWorkspaceResizeHandle({
  direction,
  onMouseDown,
  hidden = false,
}: EditorWorkspaceResizeHandleProps) {
  return (
    <div
      className={cn(
        hidden && 'pointer-events-none opacity-0',
        direction === 'row'
          ? 'h-4 w-full cursor-row-resize items-center justify-center'
          : 'flex h-full w-4 cursor-col-resize justify-center',
        'group flex flex-shrink-0 transition-opacity'
      )}
      onMouseDown={hidden ? undefined : onMouseDown}
    >
      <div
        className={cn(
          direction === 'row' ? 'h-[3px] w-20' : 'h-24 w-[3px]',
          'rounded-full bg-[hsl(var(--border))] transition-colors group-hover:bg-primary/80'
        )}
      />
    </div>
  )
}
