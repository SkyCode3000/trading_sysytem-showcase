import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type AdaptivePaneTabItem<T extends string> = {
  id: T
  label: string
  icon?: ReactNode
  disabled?: boolean
}

type AdaptivePaneTabsProps<T extends string> = {
  items: AdaptivePaneTabItem<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  className?: string
}

export default function AdaptivePaneTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className,
}: AdaptivePaneTabsProps<T>) {
  return (
    <div
      className={cn(
        'shell-panel-soft rounded-lg border border-border/60 p-1',
        className,
      )}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-0 gap-1 overflow-x-auto"
        data-testid="adaptive-pane-tabs"
      >
        {items.map((item) => {
          const selected = item.id === value
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              className={cn(
                'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--primary)/0.28)]',
                selected
                  ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.12)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.05)]'
                  : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.46)] hover:text-foreground',
                item.disabled && 'cursor-not-allowed opacity-45 hover:border-transparent hover:bg-transparent',
              )}
              data-pane-tab={item.id}
            >
              {item.icon ? <span className="shrink-0 text-current">{item.icon}</span> : null}
              <span className="whitespace-nowrap">{item.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
