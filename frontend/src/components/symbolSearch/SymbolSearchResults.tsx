import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import type { Dispatch, Ref, SetStateAction } from 'react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import Checkbox from '../ui/Checkbox'
import { highlightMatch } from './SymbolHighlight'
import {
  formatMetricNumber,
  formatPercent,
  formatPrice,
  formatQuoteVolume,
  getSignedToneClass,
  rowGridClassMulti,
  rowGridClassSingle,
  toggleSortMode,
} from './symbolSearchHelpers'
import type { SymbolSearchItem } from './symbolSearchList'
import type { SortHeaderKey, SortHeaderState, SortMode } from './symbolSearchTypes'

type SymbolVirtualWindow = {
  items: SymbolSearchItem[]
  startIndex: number
  paddingTop: number
  paddingBottom: number
}

type SymbolSearchResultsProps = {
  activeIndex: number
  activeQuote: string
  activeSymbol?: string
  isInitialStatsLoading: boolean
  isMulti: boolean
  listRef: Ref<HTMLDivElement>
  normalizedQuery: string
  onChooseSymbol: (symbol: string) => void
  onClear?: () => void
  onScrollTopChange: (scrollTop: number) => void
  onSelectAll?: () => void
  recentSet: Set<string>
  selectedSet: Set<string>
  setSortMode: Dispatch<SetStateAction<SortMode>>
  sortHeaderState: SortHeaderState
  statsLoading: boolean
  virtualWindow: SymbolVirtualWindow
  visibleItems: SymbolSearchItem[]
}

export function SymbolSearchResults({
  activeIndex,
  activeQuote,
  activeSymbol,
  isInitialStatsLoading,
  isMulti,
  listRef,
  normalizedQuery,
  onChooseSymbol,
  onClear,
  onScrollTopChange,
  onSelectAll,
  recentSet,
  selectedSet,
  setSortMode,
  sortHeaderState,
  statsLoading,
  virtualWindow,
  visibleItems,
}: SymbolSearchResultsProps) {
  const { t } = useI18n()
  const renderSortHeader = (
    key: SortHeaderKey,
    label: string,
    align: 'left' | 'right' = 'right',
  ) => {
    const active = sortHeaderState.key === key
    const direction = active ? sortHeaderState.direction : null
    const SortIcon = active ? (direction === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
    return (
      <button
        type="button"
        onClick={() => setSortMode((current) => toggleSortMode(current, key))}
        className={cn(
          'inline-flex w-full items-center gap-1.5 transition hover:text-foreground',
          align === 'right' ? 'justify-end text-right' : 'justify-start text-left',
          active ? 'text-foreground' : 'text-muted-foreground',
        )}
      >
        <span>{label}</span>
        <SortIcon size={11} className="shrink-0 opacity-80" />
      </button>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <div className="tabular-nums">
          {isInitialStatsLoading ? (
            t('symbolSearch.loadingMarkets')
          ) : (
            <>
              {visibleItems.length === 1
                ? t('symbolSearch.marketCountOne')
                : t('symbolSearch.marketCount', { count: visibleItems.length })}
              {activeQuote !== 'ALL' ? ` ${t('symbolSearch.inQuote', { quote: activeQuote })}` : ''}
            </>
          )}
        </div>
        <div className="flex items-center gap-3">
          {statsLoading ? (
            <span className="text-[11px] text-muted-foreground/80">
              {t('symbolSearch.syncingStats')}
            </span>
          ) : null}
          {isMulti ? (
            <>
              <button type="button" onClick={onSelectAll} className="transition hover:text-foreground">
                {t('symbolSearch.selectAll')}
              </button>
              <button type="button" onClick={onClear} className="transition hover:text-foreground">
                {t('common.clear')}
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
        <div
          className={cn(
            'grid items-center border-b border-border/55 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground',
            isMulti ? rowGridClassMulti : rowGridClassSingle,
          )}
        >
          {isMulti ? <span /> : null}
          {renderSortHeader('symbol', t('symbolSearch.table.symbol'), 'left')}
          {renderSortHeader('last', t('symbolSearch.table.last'))}
          {renderSortHeader('change', t('symbolSearch.table.change24h'))}
          {renderSortHeader('volatility', t('symbolSearch.table.vol24h'))}
          {renderSortHeader('quote_volume', t('symbolSearch.table.quoteVol'))}
          {renderSortHeader('spread', t('symbolSearch.table.spread'))}
          {renderSortHeader('tick', t('symbolSearch.table.tick'))}
          {renderSortHeader('min_notional', t('symbolSearch.table.min'))}
        </div>

        <div
          ref={listRef}
          className="h-full max-h-full overflow-y-auto"
          onScroll={(event) => onScrollTopChange(event.currentTarget.scrollTop)}
        >
          {visibleItems.length === 0 ? (
            <div className="flex h-full min-h-[280px] items-center justify-center px-6 text-center">
              <div>
                {isInitialStatsLoading ? (
                  <>
                    <div className="text-sm font-medium text-foreground">{t('symbolSearch.loadingMarketData')}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t('symbolSearch.loadingMarketDataCopy')}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm font-medium text-foreground">{t('symbolSearch.noMatching')}</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {t('symbolSearch.noMatchingCopy')}
                    </div>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div
              style={{
                paddingTop: virtualWindow.paddingTop,
                paddingBottom: virtualWindow.paddingBottom,
              }}
            >
              {virtualWindow.items.map(({ meta, stats }, offset) => {
                const index = virtualWindow.startIndex + offset
                const isCurrent = !isMulti && meta.symbol === activeSymbol
                const isSelected = isMulti ? selectedSet.has(meta.symbol) : isCurrent
                const isKeyboardActive = index === activeIndex

                return (
                  <div
                    key={meta.symbol}
                    onClick={() => onChooseSymbol(meta.symbol)}
                    role="button"
                    tabIndex={-1}
                    className={cn(
                      'grid min-h-[86px] w-full items-center border-b border-border/40 px-5 py-2 text-left transition last:border-b-0',
                      isMulti ? rowGridClassMulti : rowGridClassSingle,
                      isSelected
                        ? 'bg-[hsl(var(--surface-soft)/0.34)]'
                        : 'hover:bg-[hsl(var(--surface-soft)/0.26)]',
                      isKeyboardActive &&
                        'relative z-[1] bg-[hsl(var(--surface-soft)/0.4)] outline outline-1 outline-[hsl(var(--primary)/0.22)]',
                    )}
                  >
                    {isMulti ? (
                      <div className="flex items-center justify-center">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => onChooseSymbol(meta.symbol)}
                          aria-label={meta.symbol}
                          className="pointer-events-none"
                          boxClassName="h-[17px] w-[17px]"
                        />
                      </div>
                    ) : null}

                    <div className="min-w-0">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold tracking-[0.01em] text-foreground">
                          {highlightMatch(meta.symbol, normalizedQuery)}
                        </span>
                        {isCurrent ? (
                          <span className="rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary)/0.92)]">
                            {t('common.current')}
                          </span>
                        ) : null}
                        {!isCurrent && recentSet.has(meta.symbol) ? (
                          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                            {t('common.recent')}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] uppercase tracking-[0.08em] text-muted-foreground">
                        {highlightMatch(meta.base, normalizedQuery)} /{' '}
                        {highlightMatch(meta.quote, normalizedQuery)}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground/75">
                        {t('symbolSearch.highShort')} {formatPrice(stats?.high_price)} /{' '}
                        {t('symbolSearch.lowShort')} {formatPrice(stats?.low_price)}
                      </div>
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatPrice(stats?.last_price)}
                    </div>

                    <div
                      className={cn(
                        'text-right text-sm font-medium tabular-nums',
                        getSignedToneClass(stats?.price_change_percent),
                      )}
                    >
                      {formatPercent(stats?.price_change_percent, true)}
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatPercent(stats?.volatility_percent)}
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatQuoteVolume(stats?.quote_volume)}
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatPercent(stats?.spread_percent)}
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatMetricNumber(stats?.tick_size, 6)}
                    </div>

                    <div className="text-right text-sm tabular-nums text-foreground/88">
                      {formatMetricNumber(stats?.min_notional, 2)}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
