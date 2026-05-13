import type { KeyboardEvent, RefObject } from 'react'
import { Activity, ScanSearch, Send, Square } from 'lucide-react'
import Textarea from '../../components/ui/Textarea'
import { ModelSelector } from './ModelSelector'
import type { OrModel } from './types'

interface ChatComposerProps {
  input: string
  hasToken: boolean
  loading: boolean
  textareaRef: RefObject<HTMLTextAreaElement>
  modelMenuRef: RefObject<HTMLDivElement>
  modelMenuOpen: boolean
  selectedModel: string
  models: OrModel[]
  modelsLoading: boolean
  modelSearch: string
  demoCockpitEnabled: boolean
  strategyXRayActive: boolean
  onToggleModelMenu: () => void
  onToggleDemoCockpit: () => void
  onRunStrategyXRay: () => void
  onModelSearchChange: (value: string) => void
  onSelectModel: (modelId: string) => void
  onInputChange: (value: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void
  onStop: () => void
  onSend: () => void
}

export function ChatComposer({
  input,
  hasToken,
  loading,
  textareaRef,
  modelMenuRef,
  modelMenuOpen,
  selectedModel,
  models,
  modelsLoading,
  modelSearch,
  demoCockpitEnabled,
  strategyXRayActive,
  onToggleModelMenu,
  onToggleDemoCockpit,
  onRunStrategyXRay,
  onModelSearchChange,
  onSelectModel,
  onInputChange,
  onKeyDown,
  onStop,
  onSend,
}: ChatComposerProps) {
  return (
    <div className="flex-shrink-0 border-t border-border/40 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <ModelSelector
          menuRef={modelMenuRef}
          open={modelMenuOpen}
          selectedModel={selectedModel}
          models={models}
          loading={modelsLoading}
          search={modelSearch}
          onToggle={onToggleModelMenu}
          onSearchChange={onModelSearchChange}
          onSelectModel={onSelectModel}
        />
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onRunStrategyXRay}
            title={strategyXRayActive ? 'Hide Strategy X-Ray layer' : 'Show Strategy X-Ray layer'}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
              strategyXRayActive
                ? 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.11)] text-[hsl(var(--tv-amber))]'
                : 'border-border/55 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground hover:border-[hsl(var(--tv-amber)/0.24)] hover:text-[hsl(var(--tv-amber))]'
            }`}
          >
            <ScanSearch size={12} />
            <span>X-Ray</span>
          </button>
          <button
            type="button"
            onClick={onToggleDemoCockpit}
            title={demoCockpitEnabled ? 'Hide AI Demo Cockpit' : 'Show AI Demo Cockpit'}
            className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
              demoCockpitEnabled
                ? 'border-primary/30 bg-primary/10 text-primary'
                : 'border-border/55 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
            }`}
          >
            <Activity size={12} />
            <span>Cockpit</span>
          </button>
        </div>
      </div>
      <div className="flex items-end gap-2">
        <Textarea
          ref={textareaRef}
          value={input}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={hasToken ? 'Ask anything... (Enter to send, Shift+Enter for newline)' : 'Configure API key first'}
          disabled={!hasToken || loading}
          rows={1}
          className="min-h-[38px] flex-1 resize-none border-border/70 bg-[hsl(var(--surface-soft)/0.5)] disabled:opacity-50"
        />
        {loading ? (
          <button
            type="button"
            onClick={onStop}
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border border-[hsl(var(--tv-red))/40] bg-[hsl(var(--tv-red))/10] text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red))/20]"
          >
            <Square size={14} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onSend}
            disabled={!input.trim() || !hasToken}
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground disabled:opacity-40"
          >
            <Send size={15} />
          </button>
        )}
      </div>
    </div>
  )
}
