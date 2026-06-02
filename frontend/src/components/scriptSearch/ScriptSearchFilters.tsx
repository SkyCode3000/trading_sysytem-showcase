import { BookOpen, Search, UserRound, X } from 'lucide-react'
import type { RefObject } from 'react'
import type { StrategyScoutGroup } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import Input from '../ui/Input'
import type {
  ScriptCatalogScope,
  ScriptKindFilter,
  ScriptQualityFilter,
} from './scriptSearchModel'

type KindFilterOption = {
  id: ScriptKindFilter
  label: string
  resultLabel: string
}

type ScriptSearchFiltersProps = {
  catalogCount: number
  catalogScope: ScriptCatalogScope
  inputRef: RefObject<HTMLInputElement>
  kindCounts: Record<ScriptKindFilter, number>
  kindFilter: ScriptKindFilter
  kindFilterOptions: KindFilterOption[]
  qualityFilter: ScriptQualityFilter
  qualityFilterOptions: Array<{ id: ScriptQualityFilter; label: string }>
  allowLibrary: boolean
  showQualityFilter: boolean
  libraryGroups: StrategyScoutGroup[]
  libraryGroupsError: string | null
  libraryGroupsLoading: boolean
  normalizedAllowedKindCount: number
  onCatalogScopeChange: (scope: ScriptCatalogScope) => void
  onKindFilterChange: (filter: ScriptKindFilter) => void
  onQualityFilterChange: (filter: ScriptQualityFilter) => void
  onLibraryFamilySelect: (familyKey: string | null) => void
  onQueryChange: (query: string) => void
  query: string
  selectedLibraryFamilyKey: string | null
}

export default function ScriptSearchFilters({
  catalogCount,
  catalogScope,
  inputRef,
  kindCounts,
  kindFilter,
  kindFilterOptions,
  qualityFilter,
  qualityFilterOptions,
  allowLibrary,
  showQualityFilter,
  libraryGroups,
  libraryGroupsError,
  libraryGroupsLoading,
  normalizedAllowedKindCount,
  onCatalogScopeChange,
  onKindFilterChange,
  onQualityFilterChange,
  onLibraryFamilySelect,
  onQueryChange,
  query,
  selectedLibraryFamilyKey,
}: ScriptSearchFiltersProps) {
  const { t } = useI18n()
  const kindLabel = (id: ScriptKindFilter) => {
    switch (id) {
      case 'all':
        return t('scriptSearch.kind.all')
      case 'strategy':
        return t('scriptSearch.kind.strategies')
      case 'indicator':
        return t('scriptSearch.kind.indicators')
      case 'library':
        return t('scriptSearch.kind.libraries')
    }
  }
  const qualityLabel = (id: ScriptQualityFilter) =>
    id === 'cpu_gpu_parity' ? t('scriptSearch.quality.cpuGpuReady') : t('scriptSearch.quality.any')

  return (
    <div className="space-y-3 border-b border-border/50 px-5 py-4">
      {allowLibrary ? (
        <div
          className="grid gap-2 sm:grid-cols-2"
          role="tablist"
          aria-label={t('scriptSearch.catalogAria')}
        >
          {[
            { id: 'my' as const, label: t('scriptSearch.myScripts'), icon: UserRound },
            { id: 'library' as const, label: t('scriptSearch.sharedLibrary'), icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon
            const isActive = item.id === catalogScope
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onCatalogScopeChange(item.id)}
                className={cn(
                  'flex h-10 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition',
                  isActive
                    ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.82)] text-[hsl(var(--primary)/0.95)]'
                    : 'border-border/70 bg-[hsl(var(--surface-soft)/0.2)] text-muted-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.36)] hover:text-foreground',
                )}
              >
                <Icon size={14} />
                {item.label}
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={catalogScope === 'library' ? t('scriptSearch.searchLibrary') : t('scriptSearch.searchMy')}
          className="pl-9 pr-9"
          aria-label={t('scriptSearch.searchAria')}
        />
        {query ? (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition hover:text-foreground"
            aria-label={t('scriptSearch.clearSearch')}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {normalizedAllowedKindCount > 1 || showQualityFilter ? (
        <div className="grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto]">
          {normalizedAllowedKindCount > 1 ? (
            <div
              className="grid gap-2 sm:grid-cols-4"
              role="group"
              aria-label={t('scriptSearch.kindAria')}
            >
              {kindFilterOptions.map((filter) => {
                const isActive = filter.id === kindFilter
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => onKindFilterChange(filter.id)}
                    aria-pressed={isActive}
                    className={cn(
                      'flex h-10 items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs font-semibold transition',
                      isActive
                        ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.82)] text-[hsl(var(--primary)/0.95)]'
                        : 'border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground',
                    )}
                  >
                    <span className="truncate">{kindLabel(filter.id)}</span>
                    <span className="rounded-md border border-current/10 bg-background/35 px-1.5 py-0.5 text-[10px] leading-none text-current/75">
                      {kindCounts[filter.id]}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <div />
          )}
          {showQualityFilter ? (
            <div
              className="grid gap-2 sm:grid-cols-2 lg:min-w-[252px]"
              role="group"
              aria-label={t('scriptSearch.qualityAria')}
            >
              {qualityFilterOptions.map((filter) => {
                const isActive = filter.id === qualityFilter
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => onQualityFilterChange(filter.id)}
                    aria-pressed={isActive}
                    className={cn(
                      'flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-center text-xs font-semibold transition',
                      isActive
                        ? 'border-emerald-400/30 bg-[rgb(16_185_129/0.12)] text-emerald-200'
                        : 'border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground',
                    )}
                  >
                    <span className="truncate">{qualityLabel(filter.id)}</span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {catalogScope === 'library' ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <span>{t('scriptSearch.scoutCategories')}</span>
            {libraryGroupsLoading ? <span>{t('scriptSearch.scanning')}</span> : null}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => onLibraryFamilySelect(null)}
              aria-pressed={!selectedLibraryFamilyKey}
              className={cn(
                'flex min-h-14 min-w-[170px] flex-col justify-center rounded-lg border px-3 text-left transition',
                !selectedLibraryFamilyKey
                  ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.78)]'
                  : 'border-border/70 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
              )}
            >
              <span className="text-xs font-semibold text-foreground">{t('scriptSearch.allLibrary')}</span>
              <span className="mt-1 text-[11px] text-muted-foreground">
                {catalogCount} {t('scriptSearch.scripts')}
              </span>
            </button>

            {libraryGroups.map((group) => {
              const isActive = selectedLibraryFamilyKey === group.family_key
              return (
                <button
                  key={group.family_key}
                  type="button"
                  onClick={() => onLibraryFamilySelect(group.family_key)}
                  aria-pressed={isActive}
                  className={cn(
                    'flex min-h-16 min-w-[280px] max-w-[340px] flex-col justify-center rounded-lg border px-3 text-left transition',
                    isActive
                      ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.78)]'
                      : 'border-border/70 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
                  )}
                >
                  <span className="line-clamp-2 text-xs font-semibold leading-4 text-foreground">
                    {group.representative_script_name}
                  </span>
                  <span className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted-foreground">
                    {t('scriptSearch.similarScore', {
                      count: group.size,
                      score: Math.round(group.top_score),
                    })}
                    {group.tags.length > 0 ? ` - ${group.tags.slice(0, 2).join(', ')}` : ''}
                  </span>
                </button>
              )
            })}
          </div>
          {libraryGroupsError ? (
            <div className="text-xs text-destructive">{libraryGroupsError}</div>
          ) : null}
        </div>
      ) : null}

    </div>
  )
}
