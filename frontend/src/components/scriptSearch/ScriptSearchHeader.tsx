import { FolderInput, X } from 'lucide-react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import IconButton from '../ui/IconButton'
import type { ScriptSelectorViewMode } from './scriptSearchTypes'
import type { ScriptCatalogScope } from './scriptSearchModel'

type ScriptSearchHeaderProps = {
  catalogCount: number
  catalogScope: ScriptCatalogScope
  onClose: () => void
  onOpenLibrary?: () => void
  onViewModeChange: (viewMode: ScriptSelectorViewMode) => void
  showDiagnostics: boolean
  title: string
  viewMode: ScriptSelectorViewMode
}

export default function ScriptSearchHeader({
  catalogCount,
  catalogScope,
  onClose,
  onOpenLibrary,
  onViewModeChange,
  showDiagnostics,
  title,
  viewMode,
}: ScriptSearchHeaderProps) {
  const { t } = useI18n()
  const viewModeLabels = {
    compact: t('scriptSearch.compact'),
    diagnostics: t('scriptSearch.diagnostics'),
  }

  return (
    <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
      <div className="min-w-0">
        <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
      </div>
      <div className="flex items-center gap-2">
        {showDiagnostics && catalogScope === 'my' ? (
          <div className="hidden items-center rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-1 sm:flex">
            {(['compact', 'diagnostics'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onViewModeChange(mode)}
                className={cn(
                  'rounded-[9px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition',
                  viewMode === mode
                    ? 'bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {viewModeLabels[mode]}
              </button>
            ))}
          </div>
        ) : null}
        <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
          {catalogCount} {catalogScope === 'library' ? t('scriptSearch.libraryScripts') : t('scriptSearch.savedScripts')}
        </div>
        {onOpenLibrary ? (
          <button
            type="button"
            onClick={onOpenLibrary}
            className="hidden h-9 items-center gap-2 rounded-lg border border-border/75 bg-[hsl(var(--surface-soft)/0.34)] px-3 text-xs font-semibold text-foreground/88 transition hover:border-primary/22 hover:bg-[hsl(var(--surface-soft)/0.52)] hover:text-foreground md:inline-flex"
          >
            <FolderInput size={14} />
            {t('scriptSearch.tvImport')}
          </button>
        ) : null}
        <IconButton
          icon={<X size={15} />}
          onClick={onClose}
          title={t('scriptSearch.close')}
          className="h-9 w-9 rounded-[11px]"
        />
      </div>
    </div>
  )
}
