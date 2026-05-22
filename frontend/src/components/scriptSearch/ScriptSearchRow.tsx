import {
  BookOpen,
  Check,
  Copy,
  Layers3,
  Loader2,
  SlidersHorizontal,
  Zap,
} from 'lucide-react'
import type { StrategyScoutGroup } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import type { ScriptCompileSnapshot, ScriptSelectorViewMode } from './scriptSearchTypes'
import {
  normalizeScriptKind,
  type ScriptKind,
  type ScriptCatalogScope,
  type ScriptOption,
} from './scriptSearchModel'
import { toneChipClassName } from './scriptCompileSnapshot'

type ScriptSearchRowProps = {
  activeScriptId: string | null
  catalogScope: ScriptCatalogScope
  compileSnapshot: ScriptCompileSnapshot | null
  isImporting: boolean
  isRecent: boolean
  libraryGroup: StrategyScoutGroup | null
  onSelect: (script: ScriptOption) => void
  rowHeight: number
  script: ScriptOption
  viewMode: ScriptSelectorViewMode
}

export default function ScriptSearchRow({
  activeScriptId,
  catalogScope,
  compileSnapshot,
  isImporting,
  isRecent,
  libraryGroup,
  onSelect,
  rowHeight,
  script,
  viewMode,
}: ScriptSearchRowProps) {
  const { t } = useI18n()
  const isCurrent = script.id === activeScriptId
  const scriptKind = normalizeScriptKind(script.kind)
  const scriptKindLabel = (kind: ScriptKind) => {
    switch (kind) {
      case 'strategy':
        return t('scriptSearch.kind.strategy')
      case 'indicator':
        return t('scriptSearch.kind.indicator')
      case 'library':
        return t('scriptSearch.kind.library')
      case 'other':
        return t('scriptSearch.kind.script')
    }
  }

  return (
    <button
      key={script.id}
      data-testid="script-search-row"
      type="button"
      onClick={() => onSelect(script)}
      style={{ height: rowHeight }}
      className={cn(
        'flex w-full items-start justify-between gap-4 overflow-hidden border-b border-border/40 px-5 text-left transition last:border-b-0',
        catalogScope === 'my' && viewMode === 'diagnostics' ? 'py-4' : 'py-3',
        isCurrent
          ? 'bg-[hsl(var(--surface-soft)/0.36)]'
          : 'hover:bg-[hsl(var(--surface-soft)/0.26)]',
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start gap-2">
          <span
            className={cn(
              'min-w-0 text-sm font-semibold leading-5 text-foreground',
              catalogScope === 'library' || viewMode === 'compact'
                ? 'line-clamp-2 whitespace-normal break-words'
                : 'truncate',
            )}
          >
            {script.name}
          </span>
          <span className="shrink-0 rounded-md border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {scriptKindLabel(scriptKind)}
          </span>
          {catalogScope === 'my' && isCurrent ? (
            <span className="shrink-0 rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary)/0.92)]">
              {t('scriptSearch.current')}
            </span>
          ) : null}
          {isRecent ? (
            <span className="shrink-0 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              {t('scriptSearch.recent')}
            </span>
          ) : null}
        </div>

        {catalogScope === 'library' ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1 rounded-full border border-border/65 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
              <BookOpen size={11} />
              {t('scriptSearch.shared')}
            </span>
            {libraryGroup?.tags.slice(0, 3).map((tag) => (
              <span
                key={`${script.id}-${tag}`}
                className="inline-flex rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        ) : compileSnapshot ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(viewMode === 'diagnostics'
              ? compileSnapshot.diagnosticChips
              : compileSnapshot.compactChips
            ).map((chip) => (
              <span
                key={`${script.id}-${chip.label}`}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em]',
                  toneChipClassName(chip.tone),
                )}
              >
                {chip.tone === 'ok' ? <Check size={11} /> : null}
                {chip.tone === 'running' ? <Zap size={11} /> : null}
                {chip.label.includes('regs') ? <Layers3 size={11} /> : null}
                {chip.label.includes('metrics') ? <SlidersHorizontal size={11} /> : null}
                <span>{chip.label}</span>
              </span>
            ))}
          </div>
        ) : null}

        <div
          className={cn(
            'mt-2 text-xs leading-5 text-muted-foreground',
            catalogScope === 'library' || viewMode === 'compact' ? 'line-clamp-2' : 'truncate',
          )}
        >
          {catalogScope === 'library'
            ? libraryGroup
              ? t('scriptSearch.similarScore', {
                  count: libraryGroup.size,
                  score: Math.round(libraryGroup.top_score),
                })
              : t('scriptSearch.sharedSource')
            : compileSnapshot?.summary}
        </div>

        {catalogScope === 'my' && viewMode === 'diagnostics' && compileSnapshot ? (
          <div className="mt-3 grid gap-2 lg:grid-cols-2">
            <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t('scriptSearch.gpuExact')}
              </div>
              {compileSnapshot.exactDetails.length > 0 ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  {compileSnapshot.exactDetails.map((detail) => (
                    <div key={`${script.id}-exact-${detail.label}`} className="contents">
                      <span className="text-muted-foreground">{detail.label}</span>
                      <span className="truncate text-right text-foreground/92">{detail.value}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  {compileSnapshot.status?.cuda_reason ?? t('scriptSearch.exactNotExported')}
                </div>
              )}
            </div>

            <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t('scriptSearch.gpuFast')}
              </div>
              {compileSnapshot.fastDetails.length > 0 ? (
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  {compileSnapshot.fastDetails.map((detail) => (
                    <div key={`${script.id}-fast-${detail.label}`} className="contents">
                      <span className="text-muted-foreground">{detail.label}</span>
                      <span className="truncate text-right text-foreground/92">{detail.value}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  {compileSnapshot.status?.cuda_fast_reason ?? t('scriptSearch.fastNotExported')}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center justify-center">
        {catalogScope === 'library' ? (
          <span className="inline-flex h-8 items-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.58)] px-2.5 text-xs font-semibold text-[hsl(var(--primary)/0.95)]">
            {isImporting ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />}
            {t('scriptSearch.import')}
          </span>
        ) : isCurrent ? (
          <Check size={15} className="text-primary" />
        ) : null}
      </div>
    </button>
  )
}
