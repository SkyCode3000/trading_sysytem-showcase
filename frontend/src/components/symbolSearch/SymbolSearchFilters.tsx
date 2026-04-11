import { Clock3, Search, X } from 'lucide-react'
import type { KeyboardEvent as ReactKeyboardEvent, Ref } from 'react'
import { cn } from '../../lib/cn'
import { NumericInput } from '../settings/SettingsControls'
import Input from '../ui/Input'
import Select from '../ui/Select'
import type { SymbolQuoteOption } from './symbolSearchList'
import type { SymbolMeta } from './symbolSearchTypes'

type SymbolSearchFiltersProps = {
  activeQuote: string
  activeSymbol?: string
  inputRef: Ref<HTMLInputElement>
  isMulti: boolean
  maxSpreadPercent: number
  minQuoteVolumeMillions: number
  minVolatility: number
  normalizedQuery: string
  onChooseSymbol: (symbol: string) => void
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void
  query: string
  quoteOptions: SymbolQuoteOption[]
  recentItems: SymbolMeta[]
  selectedSet: Set<string>
  setActiveQuote: (value: string) => void
  setMaxSpreadPercent: (value: number) => void
  setMinQuoteVolumeMillions: (value: number) => void
  setMinVolatility: (value: number) => void
  setQuery: (value: string) => void
}

export function SymbolSearchFilters({
  activeQuote,
  activeSymbol,
  inputRef,
  isMulti,
  maxSpreadPercent,
  minQuoteVolumeMillions,
  minVolatility,
  normalizedQuery,
  onChooseSymbol,
  onSearchKeyDown,
  query,
  quoteOptions,
  recentItems,
  selectedSet,
  setActiveQuote,
  setMaxSpreadPercent,
  setMinQuoteVolumeMillions,
  setMinVolatility,
  setQuery,
}: SymbolSearchFiltersProps) {
  return (
    <div className="space-y-3 border-b border-border/50 px-5 py-4">
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={onSearchKeyDown}
          placeholder="Search symbol, base or quote"
          className="pl-9 pr-9"
          aria-label="Search symbol"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition hover:text-foreground"
            aria-label="Clear search"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {recentItems.length > 0 && !normalizedQuery ? (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
            <Clock3 size={12} />
            Recent
          </div>
          {recentItems.slice(0, 8).map((item) => {
            const selected = isMulti
              ? selectedSet.has(item.symbol)
              : item.symbol === activeSymbol
            return (
              <button
                key={`recent-${item.symbol}`}
                type="button"
                onClick={() => onChooseSymbol(item.symbol)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-xs transition',
                  selected
                    ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                    : 'border-border/75 bg-[hsl(var(--surface-soft)/0.38)] text-foreground/88 hover:border-primary/18 hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground',
                )}
              >
                <span className="font-mono">{item.symbol}</span>
                <span className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                  {item.quote}
                </span>
              </button>
            )
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[260px] flex-[1.15]">
          <Select
            value={activeQuote}
            onChange={(event) => setActiveQuote(event.target.value)}
            aria-label="Quote filter"
            className="h-10"
          >
            {quoteOptions.map((group) => (
              <option key={group.quote} value={group.quote}>
                {group.quote === 'ALL'
                  ? `All quotes (${group.count})`
                  : `${group.quote} (${group.count})`}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex min-w-[248px] flex-1 items-center gap-3">
          <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Min quote vol (M)
          </div>
          <NumericInput
            value={minQuoteVolumeMillions}
            onChange={setMinQuoteVolumeMillions}
            min={0}
            step={0.1}
            fallbackValue={0}
            size="md"
            stepperVisibility="always"
            align="right"
            className="h-10 min-w-[132px] flex-1"
            inputClassName="px-3 text-sm"
          />
        </div>

        <div className="flex min-w-[228px] flex-1 items-center gap-3">
          <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Min vol 24h (%)
          </div>
          <NumericInput
            value={minVolatility}
            onChange={setMinVolatility}
            min={0}
            step={0.1}
            fallbackValue={0}
            size="md"
            stepperVisibility="always"
            align="right"
            className="h-10 min-w-[124px] flex-1"
            inputClassName="px-3 text-sm"
          />
        </div>

        <div className="flex min-w-[220px] flex-1 items-center gap-3">
          <div className="whitespace-nowrap text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
            Max spread (%)
          </div>
          <NumericInput
            value={maxSpreadPercent}
            onChange={setMaxSpreadPercent}
            min={0}
            step={0.01}
            fallbackValue={0.4}
            size="md"
            stepperVisibility="always"
            align="right"
            className="h-10 min-w-[118px] flex-1"
            inputClassName="px-3 text-sm"
          />
        </div>
      </div>
    </div>
  )
}
