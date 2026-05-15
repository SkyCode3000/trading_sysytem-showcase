import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../../lib/cn'
import type { ToolbarTone } from './editorToolbarModel'
import { toneChipClassName } from './editorToolbarClasses'

export function ToolbarDivider() {
  return <div className="mx-1 hidden h-7 w-px shrink-0 bg-border/70 lg:block" />
}

export function ToolbarGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex items-center gap-2', className)}>{children}</div>
}

export function ToolbarStateChip({
  tone,
  label,
  meta,
  progress,
  progressIndeterminate = false,
  title,
  spinning = false,
}: {
  tone: ToolbarTone
  label: string
  meta?: string | null
  progress?: number | null
  progressIndeterminate?: boolean
  title: string
  spinning?: boolean
}) {
  const hasProgress = typeof progress === 'number' && Number.isFinite(progress)
  const progressValue = hasProgress ? Math.max(0, Math.min(100, progress)) : 0
  const showProgress = hasProgress || progressIndeterminate
  return (
    <div
      className={cn(
        'relative inline-flex shrink-0 overflow-hidden rounded-xl border shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]',
        showProgress
          ? 'h-[42px] w-[292px] items-stretch px-3 pb-2.5 pt-1.5'
          : 'h-[38px] w-[176px] items-center gap-2 px-3 py-2',
        toneChipClassName(tone)
      )}
      title={title}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {spinning ? <RefreshCw size={13} className="shrink-0 animate-spin" /> : null}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[11px] font-semibold">{label}</div>
          {meta ? <div className="truncate text-[10px] text-current/70">{meta}</div> : null}
        </div>
        {showProgress ? (
          <span className="shrink-0 rounded-full border border-current/20 bg-background/30 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-current">
            {progressIndeterminate ? 'LIVE' : `${Math.round(progressValue)}%`}
          </span>
        ) : null}
      </div>
      {showProgress ? (
        <div className="absolute inset-x-2 bottom-1 h-1 overflow-hidden rounded-full bg-background/55 shadow-inner">
          {progressIndeterminate ? (
            <div className="toolbar-progress-indeterminate h-full w-[42%] rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)/0.25),hsl(var(--primary)),hsl(var(--tv-blue)/0.85),hsl(var(--primary)/0.25))]" />
          ) : (
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))] transition-[width] duration-300"
              style={{ width: `${progressValue}%` }}
            />
          )}
        </div>
      ) : null}
    </div>
  )
}

export function ToolbarToggleButton({
  icon,
  label,
  meta,
  active,
  title,
  onClick,
}: {
  icon: ReactNode
  label: string
  meta?: string | null
  active: boolean
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.95)]'
          : 'border-border/80 bg-[hsl(var(--surface-soft)/0.68)] text-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.82)]'
      )}
    >
      {icon}
      <span>{label}</span>
      {meta ? (
        <span className="rounded-full border border-current/10 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/78">
          {meta}
        </span>
      ) : null}
    </button>
  )
}
