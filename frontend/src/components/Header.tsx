import { Bell, RotateCcw, Settings, BarChart2, Bot, Code2, Gauge } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useAppStore } from '../store/appStore'
import { useThemeStore } from '../store/themeStore'
import IconButton from './ui/IconButton'

type HeaderProps = {
  activeTab: 'editor' | 'optimizer' | 'bots'
  onTabChange: (tab: 'editor' | 'optimizer' | 'bots') => void
}

const WORKSPACE_TABS = [
  { id: 'editor', label: 'Studio', icon: Code2 },
  { id: 'optimizer', label: 'Lab', icon: Gauge },
  { id: 'bots', label: 'Bots', icon: Bot },
] as const

export default function Header({ activeTab, onTabChange }: HeaderProps) {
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

  const prevSymbol = useRef(symbol)
  const prevTimeframe = useRef(timeframe)
  const hasAutoRun = useRef(false)

  useEffect(() => {
    const symbolChanged = prevSymbol.current !== symbol
    const timeframeChanged = prevTimeframe.current !== timeframe
    const shouldRun = !hasAutoRun.current || symbolChanged || timeframeChanged

    if (shouldRun && code) {
      hasAutoRun.current = true
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe

      if (realtimeSessionId) {
        api.realtimeStop(realtimeSessionId).catch(() => {})
        setRealtimeSessionId(null)
      }

      runBacktest({ symbol, timeframe })
    }
  }, [symbol, timeframe, code, realtimeSessionId, setRealtimeSessionId])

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
    <header className="border-b border-white/5 px-4 py-3 backdrop-blur-xl">
      <div className="shell-panel flex flex-wrap items-center gap-4 rounded-[28px] px-5 py-4">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-[18px] bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.36),transparent_70%),linear-gradient(180deg,hsl(var(--surface-soft)),hsl(var(--surface)))] text-primary shadow-[0_12px_28px_hsl(var(--shadow)/0.3)]">
            <BarChart2 size={22} />
          </div>
          <div className="min-w-0">
            <div className="section-kicker">Professional trading workspace</div>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="truncate text-xl font-semibold text-foreground">
                {scriptMetadata?.title || 'Untitled Strategy'}
              </h1>
              <span className="surface-chip">
                <strong>{symbol}</strong>
              </span>
              <span className="surface-chip">
                <strong>{timeframe}</strong>
              </span>
            </div>
            <div className="mt-1 text-sm text-muted-foreground">
              One terminal for creation, optimization and live execution.
            </div>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1 rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] p-1"
            role="tablist"
            aria-label="Workspace"
          >
            {WORKSPACE_TABS.map((tab) => {
              const isActive = activeTab === tab.id
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onTabChange(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground shadow-[0_10px_24px_hsl(var(--shadow)/0.22)]'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.88)] hover:text-foreground'
                  }`}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
          <IconButton icon={<Bell size={18} />} title="Alerts" />
          <IconButton icon={<RotateCcw size={18} />} title="Replay" />
          <IconButton icon={<Settings size={18} />} title="Settings" />
          <label className="flex items-center gap-2 rounded-full border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-xs text-muted-foreground">
            <span>Theme</span>
            <select
              value={themeId}
              onChange={(e) => void setTheme(e.target.value)}
              className="bg-transparent text-xs font-medium text-foreground outline-none"
              title="Theme"
            >
              {themes.map((theme) => (
                <option key={theme.id} value={theme.id} className="bg-background">
                  {theme.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </header>
  )
}
