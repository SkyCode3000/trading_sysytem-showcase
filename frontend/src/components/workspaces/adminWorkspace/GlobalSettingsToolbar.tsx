import { RefreshCw, Search, SlidersHorizontal } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { ScopeButton } from './AdminPrimitives'
import type { SettingsScope } from './globalSettingsModel'

type GlobalSettingsToolbarProps = {
  loading: boolean
  query: string
  scope: SettingsScope
  scopeCounts: Record<SettingsScope, number>
  onQueryChange: (query: string) => void
  onReload: () => void
  onScopeChange: (scope: SettingsScope) => void
}

export default function GlobalSettingsToolbar({
  loading,
  query,
  scope,
  scopeCounts,
  onQueryChange,
  onReload,
  onScopeChange,
}: GlobalSettingsToolbarProps) {
  return (
    <div className="space-y-2 border-b border-border/60 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="relative w-72 max-w-full shrink-0">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search settings"
              size="sm"
              className="h-9 pl-8"
              aria-label="Search global settings"
            />
          </div>
          <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-1">
            <SlidersHorizontal size={14} className="mx-1 shrink-0 text-muted-foreground" />
            <SettingScopeButton
              active={scope === 'essential'}
              count={scopeCounts.essential}
              label="Essentials"
              onClick={() => onScopeChange('essential')}
            />
            <SettingScopeButton
              active={scope === 'overrides'}
              count={scopeCounts.overrides}
              label="Overrides"
              onClick={() => onScopeChange('overrides')}
            />
            <SettingScopeButton
              active={scope === 'secrets'}
              count={scopeCounts.secrets}
              label="Secrets"
              onClick={() => onScopeChange('secrets')}
            />
            <SettingScopeButton
              active={scope === 'all'}
              count={scopeCounts.all}
              label="All"
              onClick={() => onScopeChange('all')}
            />
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onReload} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
          Reload
        </Button>
      </div>
    </div>
  )
}

function SettingScopeButton({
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
    <ScopeButton
      active={active}
      label={`${label} ${count}`}
      onClick={onClick}
    />
  )
}
