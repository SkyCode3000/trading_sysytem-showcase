import { Play, Settings, Save, FolderOpen } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useMemo, useState, useEffect } from 'react'
import { useThemeStore } from '../store/themeStore'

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
  } = useAppStore()
  const { themeId, themes, setTheme } = useThemeStore()

  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showLoadDialog, setShowLoadDialog] = useState(false)
  const [strategyName, setStrategyName] = useState('')
  const [symbolOptions, setSymbolOptions] = useState<string[]>(['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT'])
  const [timeframeOptions, setTimeframeOptions] = useState<string[]>(['1m', '5m', '15m', '1h', '4h', '1d'])
  const uniqueTimeframeOptions = useMemo(
    () => Array.from(new Set(timeframeOptions.map((item) => item.trim()))).filter(Boolean),
    [timeframeOptions]
  )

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

    api
      .getTimeframes()
      .then((res) => {
        if (res.timeframes && res.timeframes.length > 0) {
          const next = Array.from(new Set(res.timeframes))
          setTimeframeOptions(next)
          if (!next.includes(timeframe)) {
            setTimeframe(next[0])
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
    <header className="h-12 border-b border-border flex items-center justify-between px-4 bg-background">
      <div className="flex items-center gap-4">
        <h1 className="text-sm font-semibold tracking-wide text-foreground">
          {scriptMetadata?.title || 'Pine Terminal'}
        </h1>

        <div className="flex items-center gap-2">
          <select
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="bg-secondary text-foreground px-2 py-1 rounded border border-border text-sm"
          >
            {symbolOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <select
            value={timeframe}
            onChange={(e) => setTimeframe(e.target.value)}
            className="bg-secondary text-foreground px-2 py-1 rounded border border-border text-sm"
          >
            {uniqueTimeframeOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>

          <select
            value={backtestEngine}
            onChange={(e) => setBacktestEngine(e.target.value as 'cpu' | 'gpu' | 'auto')}
            className="bg-secondary text-foreground px-2 py-1 rounded border border-border text-sm"
            title="Backtest engine"
          >
            <option value="cpu">CPU</option>
            <option value="gpu">GPU</option>
            <option value="auto">Auto</option>
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => setShowLoadDialog(true)}
          className="flex items-center gap-2 bg-secondary text-foreground px-2 py-1.5 rounded hover:bg-secondary/80"
          title="Load Strategy"
        >
          <FolderOpen size={16} />
        </button>

        <button
          onClick={() => {
            setStrategyName(currentStrategy?.name || '')
            setShowSaveDialog(true)
          }}
          className="flex items-center gap-2 bg-secondary text-foreground px-2 py-1.5 rounded hover:bg-secondary/80"
          title="Save Strategy"
        >
          <Save size={16} />
        </button>

        <button
          onClick={handleRun}
          className="flex items-center gap-2 bg-[#2962ff] text-white px-3 py-1.5 rounded hover:brightness-110"
        >
          <Play size={16} />
          Run Backtest
        </button>

        <select
          value={themeId}
          onChange={(e) => {
            void setTheme(e.target.value)
          }}
          className="bg-secondary text-foreground px-2 py-1.5 rounded border border-border text-sm"
          title="Theme"
        >
          {themes.map((theme) => (
            <option key={theme.id} value={theme.id}>
              {theme.label}
            </option>
          ))}
        </select>

        <button className="p-2 hover:bg-secondary rounded transition-colors">
          <Settings size={20} />
        </button>
      </div>

      {showSaveDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-4 w-80">
            <h3 className="font-bold mb-4">Save Strategy</h3>
            <input
              type="text"
              value={strategyName}
              onChange={(e) => setStrategyName(e.target.value)}
              placeholder="Strategy name"
              className="w-full px-3 py-2 bg-secondary border border-border rounded-md mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowSaveDialog(false)}
                className="px-4 py-2 bg-secondary rounded-md"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-md"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {showLoadDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg p-4 w-96 max-h-96">
            <h3 className="font-bold mb-4">Load Strategy</h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {strategies.length === 0 ? (
                <p className="text-muted-foreground text-sm">No saved strategies</p>
              ) : (
                strategies.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleLoad(s)}
                    className="w-full text-left px-3 py-2 bg-secondary rounded-md hover:bg-secondary/80"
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
