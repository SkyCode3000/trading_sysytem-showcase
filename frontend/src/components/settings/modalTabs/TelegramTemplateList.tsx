import type { ReactNode } from 'react'

export function TelegramTemplateListSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{title}</div>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

export function TelegramTemplateListButton({
  label,
  meta,
  active,
  onClick,
}: {
  label: string
  meta: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'block w-full rounded-[12px] border px-3 py-2 text-left transition',
        active
          ? 'border-primary/28 bg-[hsl(var(--primary)/0.12)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.18)] hover:border-border hover:bg-[hsl(var(--surface-soft)/0.34)]',
      ].join(' ')}
    >
      <span className="block truncate text-sm font-semibold text-foreground">{label}</span>
      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{meta}</span>
    </button>
  )
}
