import { RefreshCw, Search } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import type {
  TradingViewScriptType,
  TradingViewSortMode,
} from './tradingViewLibraryModel'

interface TradingViewLibrarySearchPanelProps {
  query: string
  scriptType: TradingViewScriptType
  sortMode: TradingViewSortMode
  searching: boolean
  loadingMore: boolean
  workspaceError: string | null
  onQueryChange: (query: string) => void
  onScriptTypeChange: (scriptType: TradingViewScriptType) => void
  onSortModeChange: (sortMode: TradingViewSortMode) => void
  onSearchSubmit: (event?: React.FormEvent<HTMLFormElement>) => void
}

export default function TradingViewLibrarySearchPanel({
  query,
  scriptType,
  sortMode,
  searching,
  loadingMore,
  workspaceError,
  onQueryChange,
  onScriptTypeChange,
  onSortModeChange,
  onSearchSubmit,
}: TradingViewLibrarySearchPanelProps) {
  return (
    <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg border-border/80 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface-soft)/0.08))]">
      <div className="border-b border-border/70 px-5 py-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
          TradingView Importer
        </div>
        <h2 className="mt-2 text-2xl font-semibold text-foreground">Strategy Store</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-strong)/0.38)] px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Source
            </div>
            <div className="mt-1 font-semibold text-foreground">TradingView</div>
          </div>
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-strong)/0.38)] px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Scope
            </div>
            <div className="mt-1 font-semibold text-foreground">Public</div>
          </div>
        </div>
      </div>

      <form className="space-y-4 px-5 py-5" onSubmit={onSearchSubmit}>
        <div>
          <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Search query
          </label>
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="strategy, mean reversion, breakout..."
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Script Type
            </label>
            <Select
              value={scriptType}
              onChange={(event) => onScriptTypeChange(event.target.value as TradingViewScriptType)}
            >
              <option value="strategy">Strategies</option>
              <option value="indicator">Indicators</option>
              <option value="library">Library</option>
              <option value="all">All</option>
            </Select>
          </div>
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Sort
            </label>
            <Select
              value={sortMode}
              onChange={(event) => onSortModeChange(event.target.value as TradingViewSortMode)}
            >
              <option value="default">Default</option>
              <option value="recent">Recent</option>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={searching || loadingMore}
          >
            {searching ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
            Search TradingView
          </Button>
        </div>

        {workspaceError ? (
          <div className="rounded-lg border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
            {workspaceError}
          </div>
        ) : null}
      </form>
    </section>
  )
}
