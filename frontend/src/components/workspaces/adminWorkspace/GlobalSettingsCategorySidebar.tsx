import { cn } from '../../../lib/cn'
import { formatCategoryLabel } from './globalSettingsModel'

type GlobalSettingsCategorySidebarProps = {
  activeCategory: string
  categories: Array<{ category: string; count: number }>
  onSelect: (category: string) => void
  total: number
}

export default function GlobalSettingsCategorySidebar({
  activeCategory,
  categories,
  onSelect,
  total,
}: GlobalSettingsCategorySidebarProps) {
  return (
    <aside className="min-w-0 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-2 lg:sticky lg:top-[5rem] lg:self-start">
      <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Categories
      </div>
      <nav className="flex gap-1 overflow-x-auto lg:block lg:max-h-[calc(100vh-11rem)] lg:space-y-1 lg:overflow-y-auto lg:pr-1">
        <CategoryButton
          active={activeCategory === 'all'}
          count={total}
          label="All"
          onClick={() => onSelect('all')}
        />
        {categories.map((item) => (
          <CategoryButton
            key={item.category}
            active={activeCategory === item.category}
            count={item.count}
            label={formatCategoryLabel(item.category)}
            onClick={() => onSelect(item.category)}
          />
        ))}
      </nav>
    </aside>
  )
}

function CategoryButton({
  active,
  count,
  label,
  onClick,
}: {
  active: boolean
  count: number
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Category ${label}, ${count} settings`}
      className={cn(
        'flex min-h-8 w-full min-w-max items-center justify-between gap-3 rounded-lg border px-2.5 text-left text-xs transition lg:min-w-0',
        active
          ? 'border-primary/24 bg-primary/10 text-primary'
          : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground',
      )}
    >
      <span className="truncate font-medium">{label}</span>
      <span className="shrink-0 rounded-full border border-current/20 px-1.5 py-0.5 text-[10px]">
        {count}
      </span>
    </button>
  )
}
