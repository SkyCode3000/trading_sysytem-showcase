import { Settings, BarChart2, Bell, RotateCcw } from 'lucide-react'
import { useAppStore } from '../store/appStore'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useEffect, useRef } from 'react'
import { useThemeStore } from '../store/themeStore'
import { shallow } from 'zustand/shallow'
import IconButton from './ui/IconButton'

export default function Header() {
  const {
    symbol,
    timeframe,
    code,
    setStrategies,
    scriptMetadata,
    realtimeSessionId,
    setRealtimeSessionId,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      code: state.code,
      setStrategies: state.setStrategies,
      scriptMetadata: state.scriptMetadata,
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
      if (code) {
        runBacktest({ symbol, timeframe })
      }
    }
  }, [symbol, timeframe, code, realtimeSessionId, setRealtimeSessionId])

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

  return (
    <header className="h-10 border-b border-border flex items-center justify-between px-2 bg-background">
      <div className="flex items-center gap-1">
        <IconButton icon={<BarChart2 size={18} />} title="Indicators" />
        <IconButton icon={<Bell size={18} />} title="Alerts" />
        <IconButton icon={<RotateCcw size={18} />} title="Replay" />
      </div>

      <div className="absolute left-1/2 -translate-x-1/2 text-xs text-muted-foreground">
        {scriptMetadata?.title || 'Untitled'}
      </div>

      <div className="flex items-center gap-1">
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

        <IconButton icon={<Settings size={18} />} title="Settings" />
      </div>
    </header>
  )
}
