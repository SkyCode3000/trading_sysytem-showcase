import { Bot, Code2, Gauge, Microscope, Plus, Trash2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import type { LabScript } from './strategyLabModel'
import StrategyLabStateBadge from './StrategyLabStateBadge'

interface StrategyLabListPanelProps {
  currentScriptAvailable: boolean
  scriptIdsCount: number
  selectedScriptId: string | null
  trackedScripts: LabScript[]
  onAddClick: () => void
  onAddCurrentScript: () => void
  onOpenScan?: () => void
  onOpenBots?: () => void
  onOpenStudio: (scriptId: string) => void
  onRemoveScript: (scriptId: string) => void
  onSelectScript: (scriptId: string) => void
}

export default function StrategyLabListPanel({
  currentScriptAvailable,
  scriptIdsCount,
  selectedScriptId,
  trackedScripts,
  onAddClick,
  onAddCurrentScript,
  onOpenScan,
  onOpenBots,
  onOpenStudio,
  onRemoveScript,
  onSelectScript,
}: StrategyLabListPanelProps) {
  return (
    <aside className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg">
      <div className="border-b border-border/70 px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Microscope size={16} className="text-[hsl(var(--primary)/0.92)]" />
              <h2 className="text-sm font-semibold text-foreground">Lab list</h2>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {scriptIdsCount} strategies
            </div>
          </div>
          <Button size="xs" variant="primary" onClick={onAddClick}>
            <Plus size={13} />
            Add
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="xs"
            variant="secondary"
            onClick={onAddCurrentScript}
            disabled={!currentScriptAvailable}
          >
            <Code2 size={13} />
            Current
          </Button>
          <Button size="xs" variant="ghost" onClick={onOpenScan}>
            <Gauge size={13} />
            Scan
          </Button>
          <Button size="xs" variant="ghost" onClick={onOpenBots}>
            <Bot size={13} />
            Bots
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {trackedScripts.length === 0 ? (
          <StrategyLabEmptyList onAddClick={onAddClick} />
        ) : (
          <div className="space-y-2">
            {trackedScripts.map((script) => (
              <StrategyLabListItem
                key={script.id}
                active={script.id === selectedScriptId}
                script={script}
                onOpenStudio={onOpenStudio}
                onRemoveScript={onRemoveScript}
                onSelectScript={onSelectScript}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}

function StrategyLabEmptyList({ onAddClick }: { onAddClick: () => void }) {
  const { t } = useI18n()

  return (
    <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-dashed border-border/70 px-5 text-center">
      <div>
        <div className="text-sm font-semibold text-foreground">{t('strategyLab.empty.title')}</div>
        <div className="mt-1 text-xs text-muted-foreground">{t('strategyLab.empty.copy')}</div>
        <Button size="sm" variant="secondary" className="mt-4" onClick={onAddClick}>
          <Plus size={14} />
          {t('strategyLab.empty.add')}
        </Button>
      </div>
    </div>
  )
}

function StrategyLabListItem({
  active,
  script,
  onOpenStudio,
  onRemoveScript,
  onSelectScript,
}: {
  active: boolean
  script: LabScript
  onOpenStudio: (scriptId: string) => void
  onRemoveScript: (scriptId: string) => void
  onSelectScript: (scriptId: string) => void
}) {
  return (
    <div
      className={cn(
        'rounded-lg border transition',
        active
          ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.62)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.16)] hover:bg-[hsl(var(--surface-soft)/0.28)]',
      )}
    >
      <button
        type="button"
        onClick={() => onSelectScript(script.id)}
        className="flex w-full items-start justify-between gap-3 px-3 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-foreground">
            {script.name}
          </span>
          <StrategyLabStateBadge scriptId={script.id} />
        </span>
      </button>
      <div className="flex items-center justify-between gap-2 border-t border-border/45 px-3 py-2">
        <button
          type="button"
          onClick={() => onOpenStudio(script.id)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
        >
          <Code2 size={12} />
          Studio
        </button>
        <button
          type="button"
          onClick={() => onRemoveScript(script.id)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-[hsl(var(--tv-red)/0.12)] hover:text-destructive"
          title="Remove"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )
}
