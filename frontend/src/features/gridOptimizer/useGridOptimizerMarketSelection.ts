import { useCallback, useEffect, useState } from 'react'
import {
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../lib/marketMetadata'
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
} from './utils'

export default function useGridOptimizerMarketSelection() {
  const [availableSymbols, setAvailableSymbols] = useState<string[]>(
    () => peekCachedSymbols() ?? DEFAULT_SYMBOLS,
  )
  const [availableTimeframes, setAvailableTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? DEFAULT_TIMEFRAMES,
  )
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'])
  const [selectedTimeframes, setSelectedTimeframes] = useState<string[]>([
    DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h',
  ])
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const [symbolDraft, setSymbolDraft] = useState<string[]>([])

  useEffect(() => {
    loadSymbols({ maxAgeMs: 5 * 60 * 1000 })
      .then((symbols) => {
        if (symbols.length > 0) {
          setAvailableSymbols(symbols)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadTimeframes({ maxAgeMs: 5 * 60 * 1000 })
      .then((timeframes) => {
        if (timeframes.length > 0) {
          setAvailableTimeframes(timeframes)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (availableSymbols.length === 0) return
    setSelectedSymbols((prev) => {
      const filtered = prev.filter((symbol) => availableSymbols.includes(symbol))
      return filtered.length > 0 ? filtered : [availableSymbols[0]]
    })
  }, [availableSymbols])

  useEffect(() => {
    if (availableTimeframes.length === 0) return
    setSelectedTimeframes((prev) => {
      const filtered = prev.filter((tf) => availableTimeframes.includes(tf))
      return filtered.length > 0 ? filtered : [availableTimeframes[0]]
    })
  }, [availableTimeframes])

  useEffect(() => {
    if (!showSymbolModal) return
    setSymbolDraft(selectedSymbols)
  }, [showSymbolModal, selectedSymbols])

  const toggleDraftSymbol = useCallback((symbol: string) => {
    setSymbolDraft((prev) =>
      prev.includes(symbol) ? prev.filter((item) => item !== symbol) : [...prev, symbol],
    )
  }, [])

  const handleConfirmSymbols = useCallback(() => {
    setSelectedSymbols(symbolDraft)
    setShowSymbolModal(false)
  }, [symbolDraft])

  const handleSelectAllSymbols = useCallback(
    () => setSymbolDraft(availableSymbols),
    [availableSymbols],
  )

  const handleClearSymbols = useCallback(() => setSymbolDraft([]), [])

  const toggleTimeframe = useCallback((timeframe: string) => {
    setSelectedTimeframes((prev) =>
      prev.includes(timeframe) ? prev.filter((item) => item !== timeframe) : [...prev, timeframe],
    )
  }, [])

  return {
    availableSymbols,
    availableTimeframes,
    handleClearSymbols,
    handleConfirmSymbols,
    handleSelectAllSymbols,
    selectedSymbols,
    selectedTimeframes,
    setSelectedSymbols,
    setSelectedTimeframes,
    setShowSymbolModal,
    setSymbolDraft,
    showSymbolModal,
    symbolDraft,
    toggleDraftSymbol,
    toggleTimeframe,
  }
}
