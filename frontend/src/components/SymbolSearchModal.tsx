import { Search } from 'lucide-react'
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import Modal from './ui/Modal'

type SymbolSearchModalSingleProps = {
  mode?: 'single'
  open: boolean
  symbols: string[]
  activeSymbol: string
  onSelect: (symbol: string) => void
  onClose: () => void
  title?: string
}

type SymbolSearchModalMultiProps = {
  mode: 'multiple'
  open: boolean
  symbols: string[]
  selectedSymbols: string[]
  onToggle: (symbol: string) => void
  onConfirm: () => void
  onClose: () => void
  onSelectAll?: () => void
  onClear?: () => void
  title?: string
}

type SymbolSearchModalProps = SymbolSearchModalSingleProps | SymbolSearchModalMultiProps

const isMultiSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalMultiProps => props.mode === 'multiple'

const isSingleSymbolSearchModalProps = (
  props: SymbolSearchModalProps,
): props is SymbolSearchModalSingleProps => props.mode !== 'multiple'

const QUOTE_SUFFIXES = [
  'USDT',
  'USDC',
  'FDUSD',
  'BUSD',
  'TUSD',
  'USDP',
  'DAI',
  'BTC',
  'ETH',
  'BNB',
  'EUR',
  'TRY',
  'GBP',
  'AUD',
  'BRL',
  'RUB',
  'UAH',
  'ZAR',
  'BIDR',
  'IDRT',
]

const resolveQuoteAsset = (symbol: string) => {
  for (const quote of QUOTE_SUFFIXES) {
    if (symbol.endsWith(quote)) return quote
  }
  return 'OTHER'
}

export default function SymbolSearchModal(props: SymbolSearchModalProps) {
  const { open, symbols, onClose } = props
  const title = props.title ?? 'Symbol search'
  const multiProps = isMultiSymbolSearchModalProps(props) ? props : null
  const singleProps = isSingleSymbolSearchModalProps(props) ? props : null
  const [query, setQuery] = useState('')
  const [activeQuote, setActiveQuote] = useState('ALL')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const deferredQuery = useDeferredValue(query)

  useEffect(() => {
    if (!open) return
    setQuery('')
    setActiveQuote('ALL')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  const normalizedQuery = deferredQuery.trim().toLowerCase()
  const filteredSymbols = useMemo(() => {
    if (!normalizedQuery) return symbols
    return symbols.filter((item) => item.toLowerCase().includes(normalizedQuery))
  }, [symbols, normalizedQuery])

  const grouped = useMemo(() => {
    const buckets = new Map<string, string[]>()
    filteredSymbols.forEach((symbol) => {
      const quote = resolveQuoteAsset(symbol)
      const bucket = buckets.get(quote)
      if (bucket) {
        bucket.push(symbol)
      } else {
        buckets.set(quote, [symbol])
      }
    })
    const order = new Map(QUOTE_SUFFIXES.map((quote, index) => [quote, index]))
    return Array.from(buckets.entries())
      .map(([quote, items]) => ({
        quote,
        items: items.slice().sort(),
      }))
      .sort((a, b) => {
        const rankA = order.has(a.quote) ? order.get(a.quote)! : Number.MAX_SAFE_INTEGER
        const rankB = order.has(b.quote) ? order.get(b.quote)! : Number.MAX_SAFE_INTEGER
        if (rankA !== rankB) return rankA - rankB
        return a.quote.localeCompare(b.quote)
      })
  }, [filteredSymbols])

  useEffect(() => {
    if (activeQuote === 'ALL') return
    if (!grouped.some((group) => group.quote === activeQuote)) {
      setActiveQuote('ALL')
    }
  }, [activeQuote, grouped])

  const visibleGroups =
    activeQuote === 'ALL'
      ? grouped
      : grouped.filter((group) => group.quote === activeQuote)

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      panelClassName="h-[520px] w-[560px] max-w-[92vw] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <div className="border-b border-[hsl(var(--panel-border))] px-4 py-3">
          <div className="text-sm font-semibold text-foreground">{title}</div>
        </div>
        <div className="px-4 py-3">
          <div className="flex items-center gap-2 rounded-md border border-[hsl(var(--panel-border))] bg-background/70 px-3 py-2">
            <Search size={16} className="text-muted-foreground" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search symbol"
              className="w-full bg-transparent text-sm text-foreground outline-none"
              aria-label="Search symbol"
            />
          </div>
        </div>
        <div className="px-4 pb-2">
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveQuote('ALL')}
              className={`rounded-full border px-3 py-1 text-[11px] ${
                activeQuote === 'ALL'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              }`}
            >
              All ({filteredSymbols.length})
            </button>
            {grouped.map((group) => (
              <button
                key={group.quote}
                type="button"
                onClick={() => setActiveQuote(group.quote)}
                className={`rounded-full border px-3 py-1 text-[11px] ${
                  activeQuote === group.quote
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {group.quote} ({group.items.length})
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 px-4 pb-3">
          <div className="relative h-full overflow-y-auto rounded-md border border-[hsl(var(--panel-border))]">
            {filteredSymbols.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground">No matches.</div>
            ) : (
              visibleGroups.map((group) => (
                <div key={group.quote} className="border-b border-border/60 last:border-b-0">
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/60 bg-[hsl(var(--panel-bg))] px-3 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                    <span>{group.quote}</span>
                    <span>{group.items.length}</span>
                  </div>
                    {group.items.map((item) => {
                      const isActive = multiProps
                        ? multiProps.selectedSymbols.includes(item)
                        : item === singleProps!.activeSymbol
                      if (multiProps) {
                        return (
                          <label
                            key={item}
                            className={`grid cursor-pointer grid-cols-[36px_1fr] items-center gap-2 px-3 py-2 text-sm ${
                              isActive
                                ? 'bg-secondary/60'
                                : 'text-foreground hover:bg-secondary/40'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isActive}
                              onChange={() => multiProps.onToggle(item)}
                              className="rounded"
                            />
                            <span>{item}</span>
                          </label>
                        )
                      }
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => singleProps!.onSelect(item)}
                          className={`w-full px-3 py-2 text-left text-sm ${
                            isActive
                              ? 'bg-primary text-primary-foreground'
                              : 'text-foreground hover:bg-secondary/70'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    })}
                </div>
              ))
            )}
          </div>
        </div>
        {multiProps ? (
          <div className="flex items-center justify-between border-t border-border px-4 py-3">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>{multiProps.selectedSymbols.length} selected</span>
              <button
                type="button"
                onClick={multiProps.onSelectAll}
                className="text-foreground hover:text-primary"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={multiProps.onClear}
                className="text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.75)] px-3.5 py-2 text-xs font-medium text-foreground transition hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.92)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={multiProps.onConfirm}
                className="rounded-xl border border-primary/30 bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-[0_14px_30px_hsl(var(--shadow)/0.32)]"
              >
                Confirm
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
