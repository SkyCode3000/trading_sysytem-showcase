import { Bell, Settings, BarChart2, Bot, Code2, Gauge, MessageSquare, Activity, Globe2, FolderDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { runBacktest } from '../lib/backtestRunner'
import {
  loadScript,
  loadScripts,
  peekCachedScripts,
  toScriptListItem,
  toScriptListItems,
} from '../lib/strategyCatalog'
import { useAppStore } from '../store/appStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { useThemeStore } from '../store/themeStore'
import IconButton from './ui/IconButton'
import Select from './ui/Select'

type HeaderProps = {
  activeTab: 'editor' | 'optimizer' | 'library' | 'imports' | 'bots'
  onTabChange: (tab: 'editor' | 'optimizer' | 'library' | 'imports' | 'bots') => void
  auxPanel?: 'ai' | 'monitor' | 'notifications' | null
  onToggleNotificationsPanel?: () => void
  onToggleAiPanel?: () => void
  onToggleMonitorPanel?: () => void
  onOpenSettings?: () => void
}

const WORKSPACE_TABS = [
  { id: 'library', label: 'Library', icon: Globe2 },
  { id: 'imports', label: 'Imports', icon: FolderDown },
  { id: 'editor', label: 'Studio', icon: Code2 },
  { id: 'optimizer', label: 'Lab', icon: Gauge },
  { id: 'bots', label: 'Bots', icon: Bot },
] as const

export default function Header({
  activeTab,
  onTabChange,
  auxPanel,
  onToggleNotificationsPanel,
  onToggleAiPanel,
  onToggleMonitorPanel,
  onOpenSettings,
}: HeaderProps) {
  const {
    symbol,
    timeframe,
    code,
    currentStrategy,
    setCurrentStrategy,
    setCode,
    setStrategies,
    scriptMetadata,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      code: state.code,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
      setStrategies: state.setStrategies,
      scriptMetadata: state.scriptMetadata,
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
  const { unreadCount } = useNotificationsStore(
    (state) => ({
      unreadCount: state.unreadCount,
    }),
    shallow
  )
  const prevSymbol = useRef(symbol)
  const prevTimeframe = useRef(timeframe)
  const prevStrategyId = useRef(currentStrategy?.id ?? null)
  const hasAutoRun = useRef(false)
  const [strategiesReady, setStrategiesReady] = useState(false)

  // Reset autoRun flag when a different strategy is loaded (not on manual code edits)
  useEffect(() => {
    const newId = currentStrategy?.id ?? null
    if (newId !== prevStrategyId.current) {
      prevStrategyId.current = newId
      hasAutoRun.current = false
    }
  }, [currentStrategy])

  useEffect(() => {
    if (activeTab !== 'editor') return

    if (useAppStore.getState().isLoading) {
      hasAutoRun.current = true
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe
      return
    }

    const symbolChanged = prevSymbol.current !== symbol
    const timeframeChanged = prevTimeframe.current !== timeframe
    const shouldRun = !hasAutoRun.current || symbolChanged || timeframeChanged

    if (!strategiesReady || !shouldRun || !code) return

    const timer = window.setTimeout(() => {
      hasAutoRun.current = true
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe
      void runBacktest({
        symbol,
        timeframe,
        historyScope: 'loaded',
        background: true,
      })
    }, 180)

    return () => window.clearTimeout(timer)
  }, [activeTab, strategiesReady, symbol, timeframe, code])

  useEffect(() => {
    let cancelled = false
    const applyScripts = (list: ReturnType<typeof toScriptListItems>) => {
      setStrategies(list)
    }

    const restoreLastOpenedScript = async (list: ReturnType<typeof toScriptListItems>) => {
      const latestState = useAppStore.getState()
      if (latestState.currentStrategy || !latestState.lastOpenedStrategyId) return
      const restored = list.find((item) => item.id === latestState.lastOpenedStrategyId)
      if (!restored) return
      if (restored.code) {
        setCurrentStrategy(restored)
        setCode(restored.code)
        return
      }

      const script = await loadScript(restored.id)
      if (cancelled) return
      setCurrentStrategy(toScriptListItem(script))
      setCode(script.code)
    }

    const cached = peekCachedScripts()
    if (cached) {
      const items = toScriptListItems(cached)
      applyScripts(items)
      void restoreLastOpenedScript(items)
      setStrategiesReady(true)
    } else {
      setStrategiesReady(false)
    }

    void loadScripts({ maxAgeMs: 60 * 1000 })
      .then((list) => {
        if (cancelled) return
        const items = toScriptListItems(list)
        applyScripts(items)
        return restoreLastOpenedScript(items)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setStrategiesReady(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [setCode, setCurrentStrategy, setStrategies])

  return (
    <header className="border-b border-white/5 px-4 py-2 backdrop-blur-xl">
      <div className="shell-panel flex flex-wrap items-center gap-3 rounded-[20px] px-4 py-3">
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.32),transparent_70%),linear-gradient(180deg,hsl(var(--surface-soft)),hsl(var(--surface)))] text-primary shadow-[0_8px_18px_hsl(var(--shadow)/0.2)]">
            <BarChart2 size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-semibold text-foreground">
                {scriptMetadata?.title || 'Untitled Strategy'}
              </h1>
            </div>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          <div
            className="flex items-center gap-1 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] p-1"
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
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all ${
                    isActive
                      ? 'border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.92)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04),0_8px_18px_hsl(var(--shadow)/0.14)]'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.88)] hover:text-foreground'
                  }`}
                >
                  <Icon size={14} className={isActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={onToggleNotificationsPanel}
            title="Notifications"
            className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-all ${
              auxPanel === 'notifications'
                ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                : 'border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)] hover:text-foreground'
            }`}
          >
            <span className="relative inline-flex">
              <Bell size={18} />
              {unreadCount > 0 ? (
                <span className="absolute -right-2 -top-2 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.92)] px-1 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              ) : null}
            </span>
          </button>
          <IconButton icon={<Settings size={18} />} title="Settings" onClick={onOpenSettings} />
          <button
            type="button"
            onClick={onToggleAiPanel}
            title="AI Assistant"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
              auxPanel === 'ai'
                ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                : 'border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
            }`}
          >
            <MessageSquare size={14} />
            <span>AI</span>
          </button>
          <button
            type="button"
            onClick={onToggleMonitorPanel}
            title="System Monitor"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
              auxPanel === 'monitor'
                ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                : 'border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
            }`}
          >
            <Activity size={14} />
            <span>Monitor</span>
          </button>
          <label className="flex items-center gap-2 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-1.5 text-xs text-muted-foreground">
            <span>Theme</span>
            <Select
              value={themeId}
              onChange={(e) => void setTheme(e.target.value)}
              className="h-auto min-w-[112px] border-none bg-transparent px-0 py-0 text-xs font-medium text-foreground shadow-none focus-visible:ring-0"
              title="Theme"
            >
              {themes.map((theme) => (
                <option key={theme.id} value={theme.id}>
                  {theme.label}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </div>
    </header>
  )
}
