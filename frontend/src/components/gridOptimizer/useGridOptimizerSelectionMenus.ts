import type { MutableRefObject } from 'react'
import { useState, useMemo, useEffect, useRef, useCallback, useDeferredValue } from 'react'
import type { OptimizerExecutionMode } from '../../lib/api'
import {
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../lib/marketMetadata'
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
  formatTimeframeLabel,
} from './utils'

type StrategyOption = {
  id: string
  name: string
  code: string
}

const createMenuPosition = (
  trigger: HTMLButtonElement | null,
  estimatedHeight: number
) => {
  if (!trigger) return null
  const rect = trigger.getBoundingClientRect()
  const margin = 8
  const viewportWidth = window.innerWidth
  const width = Math.min(Math.max(rect.width, 220), viewportWidth - margin * 2)
  let left = rect.left
  if (left + width > viewportWidth - margin) left = Math.max(margin, viewportWidth - margin - width)
  if (left < margin) left = margin
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  let top = rect.bottom + 8
  if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
    top = Math.max(margin, rect.top - estimatedHeight - 8)
  }
  return { top, left, width }
}

export default function useGridOptimizerSelectionMenus({
  strategies,
  currentStrategy,
}: {
  strategies: StrategyOption[]
  currentStrategy: { id: string } | null
}) {
  const [availableSymbols, setAvailableSymbols] = useState<string[]>(
    () => peekCachedSymbols() ?? DEFAULT_SYMBOLS
  )
  const [availableTimeframes, setAvailableTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? DEFAULT_TIMEFRAMES
  )
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'])
  const [selectedTimeframes, setSelectedTimeframes] = useState<string[]>([DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h'])
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const [symbolQuery, setSymbolQuery] = useState('')
  const [symbolDraft, setSymbolDraft] = useState<string[]>([])
  const [topK, setTopK] = useState(20)
  const [sortBy, setSortBy] = useState('total_return')
  const [execMode, setExecMode] = useState<OptimizerExecutionMode>('cpu')
  const [showParams, setShowParams] = useState(true)
  const [rangeFrom, setRangeFrom] = useState<string>('')
  const [rangeTo, setRangeTo] = useState<string>('')
  const [selectedStrategyId, setSelectedStrategyId] = useState<string | null>(null)
  const [isRunModalOpen, setIsRunModalOpen] = useState(false)

  const [timeframeMenuOpen, setTimeframeMenuOpen] = useState(false)
  const [strategyMenuOpen, setStrategyMenuOpen] = useState(false)
  const [modeMenuOpen, setModeMenuOpen] = useState(false)
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const timeframeMenuRef = useRef<HTMLDivElement | null>(null)
  const timeframeMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const timeframeMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const strategyMenuRef = useRef<HTMLDivElement | null>(null)
  const strategyMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const strategyMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const modeMenuRef = useRef<HTMLDivElement | null>(null)
  const modeMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const modeMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const sortMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const sortMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const [strategyMenuStyle, setStrategyMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const [modeMenuStyle, setModeMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const [sortMenuStyle, setSortMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const [timeframeMenuStyle, setTimeframeMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const deferredSymbolQuery = useDeferredValue(symbolQuery)

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? null,
    [strategies, selectedStrategyId]
  )
  const normalizedSymbolQuery = deferredSymbolQuery.trim().toLowerCase()
  const filteredSymbols = useMemo(() => {
    if (!normalizedSymbolQuery) return availableSymbols
    return availableSymbols.filter((item) => item.toLowerCase().includes(normalizedSymbolQuery))
  }, [availableSymbols, normalizedSymbolQuery])
  const timeframeSummary = useMemo(() => {
    if (selectedTimeframes.length === 0) return 'Select timeframes'
    const labels = selectedTimeframes.map(formatTimeframeLabel)
    if (labels.length <= 2) return labels.join(', ')
    return `${labels.slice(0, 2).join(', ')} +${selectedTimeframes.length - 2}`
  }, [selectedTimeframes])

  const updateTimeframeMenuPosition = useCallback(() => {
    setTimeframeMenuStyle(createMenuPosition(timeframeMenuTriggerRef.current, 360))
  }, [])
  const updateStrategyMenuPosition = useCallback(() => {
    setStrategyMenuStyle(createMenuPosition(strategyMenuTriggerRef.current, 320))
  }, [])
  const updateModeMenuPosition = useCallback(() => {
    setModeMenuStyle(createMenuPosition(modeMenuTriggerRef.current, 320))
  }, [])
  const updateSortMenuPosition = useCallback(() => {
    setSortMenuStyle(createMenuPosition(sortMenuTriggerRef.current, 320))
  }, [])

  useEffect(() => {
    if (selectedStrategyId) return
    if (currentStrategy?.id) setSelectedStrategyId(currentStrategy.id)
    else if (strategies.length > 0) setSelectedStrategyId(strategies[0].id)
  }, [currentStrategy, selectedStrategyId, strategies])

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
    setSymbolQuery('')
  }, [showSymbolModal, selectedSymbols])

  const bindMenuLifecycle = useCallback((
    open: boolean,
    close: () => void,
    containerRef: MutableRefObject<HTMLDivElement | null>,
    popoverRef: MutableRefObject<HTMLDivElement | null>,
    reposition: () => void,
  ) => {
    if (!open) return undefined
    reposition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      close()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const handleReposition = () => reposition()
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [])

  useEffect(() => bindMenuLifecycle(timeframeMenuOpen, () => setTimeframeMenuOpen(false), timeframeMenuRef, timeframeMenuPopoverRef, updateTimeframeMenuPosition), [bindMenuLifecycle, timeframeMenuOpen, updateTimeframeMenuPosition])
  useEffect(() => bindMenuLifecycle(strategyMenuOpen, () => setStrategyMenuOpen(false), strategyMenuRef, strategyMenuPopoverRef, updateStrategyMenuPosition), [bindMenuLifecycle, strategyMenuOpen, updateStrategyMenuPosition])
  useEffect(() => bindMenuLifecycle(modeMenuOpen, () => setModeMenuOpen(false), modeMenuRef, modeMenuPopoverRef, updateModeMenuPosition), [bindMenuLifecycle, modeMenuOpen, updateModeMenuPosition])
  useEffect(() => bindMenuLifecycle(sortMenuOpen, () => setSortMenuOpen(false), sortMenuRef, sortMenuPopoverRef, updateSortMenuPosition), [bindMenuLifecycle, sortMenuOpen, updateSortMenuPosition])

  const toggleDraftSymbol = useCallback((symbol: string) => {
    setSymbolDraft((prev) => prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol])
  }, [])
  const handleConfirmSymbols = useCallback(() => {
    setSelectedSymbols(symbolDraft)
    setShowSymbolModal(false)
  }, [symbolDraft])
  const handleSelectAllSymbols = useCallback(() => setSymbolDraft(filteredSymbols), [filteredSymbols])
  const handleClearSymbols = useCallback(() => setSymbolDraft([]), [])
  const toggleTimeframe = useCallback((tf: string) => {
    setSelectedTimeframes((prev) => prev.includes(tf) ? prev.filter((t) => t !== tf) : [...prev, tf])
  }, [])

  return {
    availableSymbols,
    availableTimeframes,
    selectedSymbols,
    setSelectedSymbols,
    selectedTimeframes,
    setSelectedTimeframes,
    showSymbolModal,
    setShowSymbolModal,
    symbolQuery,
    setSymbolQuery,
    symbolDraft,
    setSymbolDraft,
    topK,
    setTopK,
    sortBy,
    setSortBy,
    execMode,
    setExecMode,
    showParams,
    setShowParams,
    rangeFrom,
    setRangeFrom,
    rangeTo,
    setRangeTo,
    selectedStrategyId,
    setSelectedStrategyId,
    isRunModalOpen,
    setIsRunModalOpen,
    selectedStrategy,
    filteredSymbols,
    timeframeSummary,
    toggleDraftSymbol,
    handleConfirmSymbols,
    handleSelectAllSymbols,
    handleClearSymbols,
    toggleTimeframe,
    strategyMenuOpen,
    setStrategyMenuOpen,
    strategyMenuStyle,
    strategyMenuRef,
    strategyMenuTriggerRef,
    strategyMenuPopoverRef,
    timeframeMenuOpen,
    setTimeframeMenuOpen,
    timeframeMenuStyle,
    timeframeMenuRef,
    timeframeMenuTriggerRef,
    timeframeMenuPopoverRef,
    modeMenuOpen,
    setModeMenuOpen,
    modeMenuStyle,
    modeMenuRef,
    modeMenuTriggerRef,
    modeMenuPopoverRef,
    sortMenuOpen,
    setSortMenuOpen,
    sortMenuStyle,
    sortMenuRef,
    sortMenuTriggerRef,
    sortMenuPopoverRef,
  }
}
