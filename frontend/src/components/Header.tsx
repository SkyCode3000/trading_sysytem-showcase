import { Play, Settings, Save, FolderOpen, BarChart2, Bell, RotateCcw } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useState, useEffect, useRef } from 'react'
import { useThemeStore } from '../store/themeStore'
import { shallow } from 'zustand/shallow'
import TimeframeSelector from './TimeframeSelector'

export default function Header() {
  const {
    symbol,
    setSymbol,
    timeframe,
    setTimeframe,
    code,
    setCode,
    setError,
    currentStrategy,
    setCurrentStrategy,
    strategies,
    setStrategies,
    backtestEngine,
    setBacktestEngine,
    scriptMetadata,
    isLoading,
    realtimeSessionId,
    setRealtimeSessionId,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      setSymbol: state.setSymbol,
      timeframe: state.timeframe,
      setTimeframe: state.setTimeframe,
      code: state.code,
      setCode: state.setCode,
      setError: state.setError,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      backtestEngine: state.backtestEngine,
      setBacktestEngine: state.setBacktestEngine,
      scriptMetadata: state.scriptMetadata,
      isLoading: state.isLoading,
      realtimeSessionId: state.realtimeSessionId,
      setRealtimeSessionId: state.setRealtimeSessionId,
    }),
    shallow
  )
  const { themeId, themes, setTheme } = useThemeStore(
    (state) => ({
      themeId: state.themeId,
      themes: state.themes,
      setTheme: state.setTheme,
    }),
    shallow
  )

  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showLoadDialog, setShowLoadDialog] = useState(false)
  const [strategyName, setStrategyName] = useState('')
  const [symbolOptions, setSymbolOptions] = useState<string[]>(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT'])
  
  // Track if initial load is complete to avoid auto-backtest on mount
  const isInitialMount = useRef(true)
  const prevSymbol = useRef(symbol)
  const prevTimeframe = useRef(timeframe)
  
  // Auto-run backtest when symbol or timeframe changes
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false
      return
    }
    
    const symbolChanged = prevSymbol.current !== symbol
    const timeframeChanged = prevTimeframe.current !== timeframe
    
    if (symbolChanged || timeframeChanged) {
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe
      
      // Stop existing realtime session immediately
      if (realtimeSessionId) {
        api.realtimeStop(realtimeSessionId).catch(() => {})
        setRealtimeSessionId(null)
      }
      
      // Run backtest with new params if we have code
      if (code && !isLoading) {
        runBacktest({ symbol, timeframe })
      }
    }
  }, [symbol, timeframe, code, isLoading, realtimeSessionId, setRealtimeSessionId])

  // Load strategies on mount
  useEffect(() => {
    api
      .listStrategies()
      .then((list) => {
        setStrategies(
          list.map((s) => ({
            id: s.id,
            name: s.name,
            code: s.code,
            createdAt: s.created_at,
            updatedAt: s.updated_at,
          }))
        )
      })
      .catch(() => {})
  }, [setStrategies])

  useEffect(() => {
    if (!showSaveDialog && !showLoadDialog) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSaveDialog(false)
        setShowLoadDialog(false)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [showSaveDialog, showLoadDialog])

  useEffect(() => {
    api
      .getSymbols()
      .then((res) => {
        if (res.symbols && res.symbols.length > 0) {
          const next = res.symbols.slice(0, 500)
          setSymbolOptions(next)
          if (!next.includes(symbol)) {
            setSymbol(next[0])
          }
        }
      })
      .catch(() => {})

  }, [])

  const handleSave = async () => {
    const name = strategyName || currentStrategy?.name || 'Untitled Strategy'
    try {
      const saved = await api.saveStrategy(name, code, currentStrategy?.id)
      setCurrentStrategy({
        id: saved.id,
        name: saved.name,
        code: saved.code,
        createdAt: saved.created_at,
        updatedAt: saved.updated_at,
      })
      // Refresh list
      const list = await api.listStrategies()
      setStrategies(
        list.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
        }))
      )
      setShowSaveDialog(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    }
  }

  const handleLoad = (strategy: (typeof strategies)[0]) => {
    setCode(strategy.code)
    setCurrentStrategy(strategy)
    setShowLoadDialog(false)
  }

  const handleRun = async () => {
    await runBacktest()
  }

  return (
    <header className="h-10 border-b border-border flex items-center justify-between px-2 bg-background">
      {/* Left section: Symbol + Timeframe */}
      <div className="flex items-center gap-1">
        {/* Symbol selector */}
        <button className="flex items-center gap-1.5 px-2 py-1.5 rounded hover:bg-secondary text-foreground">
          <span className="w-5 h-5 rounded-full bg-[#F0B90B] flex items-center justify-center text-[10px] font-bold text-black">
            ₿
          </span>
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="bg-transparent text-foreground text-sm font-medium cursor-pointer outline-none appearance-none pr-4"
            aria-label="Symbol"
          >
            {symbolOptions.map((item) => (
              <option key={item} value={item} className="bg-background">
                {item}
              </option>
            ))}
          </select>
        </button>

        <div className="w-px h-5 bg-border mx-1" />

        {/* Timeframe selector */}
        <TimeframeSelector value={timeframe} onChange={setTimeframe} />

        <div className="w-px h-5 bg-border mx-1" />

        {/* Toolbar buttons */}
        <button className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground" title="Indicators">
          <BarChart2 size={18} />
        </button>
        <button className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground" title="Alerts">
          <Bell size={18} />
        </button>
        <button className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground" title="Replay">
          <RotateCcw size={18} />
        </button>
      </div>

      {/* Center: Title */}
      <div className="absolute left-1/2 -translate-x-1/2 text-xs text-muted-foreground">
        {scriptMetadata?.title || 'Untitled'}
      </div>

      {/* Right section: Actions */}
      <div className="flex items-center gap-1">
        <button
          onClick={() => setShowLoadDialog(true)}
          className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground"
          title="Load Strategy"
        >
          <FolderOpen size={18} />
        </button>

        <button
          onClick={() => {
            setStrategyName(currentStrategy?.name || '')
            setShowSaveDialog(true)
          }}
          className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground"
          title="Save Strategy"
        >
          <Save size={18} />
        </button>

        <div className="w-px h-5 bg-border mx-1" />

        <select
          value={backtestEngine}
          onChange={(e) => setBacktestEngine(e.target.value as 'cpu' | 'gpu' | 'auto')}
          className="bg-secondary text-foreground px-2 py-1 rounded text-xs cursor-pointer outline-none"
          title="Backtest engine"
        >
          <option value="cpu">CPU</option>
          <option value="gpu">GPU</option>
          <option value="auto">Auto</option>
        </select>

        <button
          onClick={handleRun}
          disabled={isLoading}
          className="flex items-center gap-1.5 bg-primary text-primary-foreground px-3 py-1.5 rounded text-xs font-medium hover:bg-primary/90 disabled:opacity-50"
        >
          {isLoading ? (
            <span className="h-3.5 w-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
          {isLoading ? 'Running...' : 'Run'}
        </button>

        <div className="w-px h-5 bg-border mx-1" />

        <select
          value={themeId}
          onChange={(e) => void setTheme(e.target.value)}
          className="bg-transparent text-muted-foreground text-xs cursor-pointer outline-none"
          title="Theme"
        >
          {themes.map((theme) => (
            <option key={theme.id} value={theme.id} className="bg-background">
              {theme.label}
            </option>
          ))}
        </select>

        <button className="p-1.5 rounded hover:bg-secondary text-muted-foreground hover:text-foreground" title="Settings">
          <Settings size={18} />
        </button>
      </div>

      {showSaveDialog && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={() => setShowSaveDialog(false)}
        >
          <div
            className="bg-background border border-border rounded-lg p-4 w-80"
            role="dialog"
            aria-modal="true"
            aria-labelledby="save-strategy-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="save-strategy-title" className="font-bold mb-4">
              Save Strategy
            </h3>
            <input
              type="text"
              value={strategyName}
              onChange={(e) => setStrategyName(e.target.value)}
              placeholder="Strategy name"
              className="w-full px-3 py-2 bg-secondary border border-border rounded-md mb-4"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowSaveDialog(false)}
                className="px-4 py-2 bg-secondary rounded-md"
                type="button"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-md"
                type="button"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showLoadDialog && (
        <div
          className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"
          onClick={() => setShowLoadDialog(false)}
        >
          <div
            className="bg-background border border-border rounded-lg p-4 w-96 max-h-96"
            role="dialog"
            aria-modal="true"
            aria-labelledby="load-strategy-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h3 id="load-strategy-title" className="font-bold mb-4">
              Load Strategy
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {strategies.length === 0 ? (
                <p className="text-muted-foreground text-sm">No saved strategies</p>
              ) : (
                strategies.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleLoad(s)}
                    className="w-full text-left px-3 py-2 bg-secondary rounded-md hover:bg-secondary/80"
                    type="button"
                  >
                    <div className="font-medium">{s.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {new Date(s.updatedAt).toLocaleDateString()}
                    </div>
                  </button>
                ))
              )}
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowLoadDialog(false)}
                className="px-4 py-2 bg-secondary rounded-md"
                type="button"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  )
}
