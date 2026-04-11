import type { RefObject } from 'react'
import { ChevronDown } from 'lucide-react'
import Input from '../../components/ui/Input'
import { formatPrice } from './prompt'
import type { OrModel } from './types'

interface ModelSelectorProps {
  menuRef: RefObject<HTMLDivElement>
  open: boolean
  selectedModel: string
  models: OrModel[]
  loading: boolean
  search: string
  onToggle: () => void
  onSearchChange: (value: string) => void
  onSelectModel: (modelId: string) => void
}

export function ModelSelector({
  menuRef,
  open,
  selectedModel,
  models,
  loading,
  search,
  onToggle,
  onSearchChange,
  onSelectModel,
}: ModelSelectorProps) {
  const selectedModelName =
    models.find((model) => model.id === selectedModel)?.name ??
    selectedModel.split('/').pop() ??
    selectedModel
  const filteredModels = models.filter((model) =>
    (model.name ?? model.id).toLowerCase().includes(search.toLowerCase()) ||
    model.id.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div ref={menuRef} className="relative mb-2">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-1.5 rounded-xl border border-border/60 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1.5 text-[11px] text-muted-foreground hover:border-primary/30 hover:text-foreground"
      >
        <span className="max-w-[160px] truncate">{selectedModelName}</span>
        <ChevronDown size={11} />
      </button>
      {open && (
        <div className="absolute bottom-full left-0 z-20 mb-1 w-72 overflow-hidden rounded-[16px] border border-border/70 bg-[hsl(var(--surface)/0.98)] shadow-[0_16px_34px_hsl(var(--background)/0.34)] backdrop-blur-xl">
          <div className="relative border-b border-border/40 px-3 py-2">
            <Input
              autoFocus
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search models..."
              size="sm"
              className="rounded-lg border-border/60 bg-[hsl(var(--surface-soft)/0.5)] text-xs"
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {loading && (
              <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
                <div className="h-3 w-3 animate-spin rounded-full border border-primary/40 border-t-primary" />
                Loading...
              </div>
            )}
            {!loading && filteredModels.map((model) => (
              <button
                key={model.id}
                type="button"
                onClick={() => onSelectModel(model.id)}
                className={`flex w-full items-start gap-2 px-3 py-2 text-left transition hover:bg-[hsl(var(--surface-soft)/0.6)] ${
                  model.id === selectedModel ? 'text-primary' : 'text-foreground'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{model.name ?? model.id}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground/60">{model.id}</div>
                </div>
                {model.pricing && (
                  <div className="flex-shrink-0 text-right font-mono text-[10px] text-muted-foreground">
                    <div>{formatPrice(model.pricing.prompt)}</div>
                    <div>{formatPrice(model.pricing.completion)}</div>
                  </div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
