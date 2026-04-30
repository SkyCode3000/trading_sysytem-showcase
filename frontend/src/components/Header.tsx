import {
  Activity,
  Bell,
  Bot,
  Bug,
  ChevronDown,
  Code2,
  Database,
  Gauge,
  Globe2,
  MessageSquare,
  Microscope,
  Settings,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { cn } from '../lib/cn'
import { runBacktest } from '../lib/backtestRunner'
import {
  loadScript,
  loadScripts,
  peekCachedScripts,
  toScriptListItem,
  toScriptListItems,
} from '../lib/scriptCatalog'
import { useAppStore } from '../store/appStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { useThemeStore } from '../store/themeStore'
import IconButton from './ui/IconButton'
import Select from './ui/Select'

type HeaderProps = {
  activeTab: 'editor' | 'research' | 'optimizer' | 'library' | 'imports' | 'bots'
  onTabChange: (tab: 'editor' | 'research' | 'optimizer' | 'library' | 'imports' | 'bots') => void
  auxPanel?: 'ai' | 'monitor' | 'notifications' | null
  onToggleNotificationsPanel?: () => void
  onToggleAiPanel?: () => void
  onToggleMonitorPanel?: () => void
  onOpenSettings?: () => void
}

type WorkspaceTabId = HeaderProps['activeTab']
type WorkspaceNavItem = {
  id: WorkspaceTabId
  label: string
  shortLabel?: string
  icon: typeof Code2
  description?: string
}

const MAIN_WORKSPACE_TABS = [
  { id: 'editor', label: 'Studio', icon: Code2, description: 'Build and test strategies' },
  { id: 'research', label: 'Research', icon: Microscope, description: 'Investigate strategy state' },
  { id: 'optimizer', label: 'Lab', icon: Gauge, description: 'Optimize parameters' },
  { id: 'bots', label: 'Bots', icon: Bot, description: 'Monitor and control running bots' },
] satisfies WorkspaceNavItem[]

const IMPORT_WORKSPACE: WorkspaceNavItem = {
  id: 'library',
  label: 'TV Library',
  shortLabel: 'Import',
  icon: Globe2,
  description: 'Find and import public TradingView scripts',
}

const DEBUG_WORKSPACES = [
  {
    id: 'imports',
    label: 'Imported Corpus',
    shortLabel: 'Corpus',
    icon: Database,
    description: 'Internal corpus, collector and parity diagnostics',
  },
] satisfies WorkspaceNavItem[]

const WORKSPACE_TITLE_META = {
  editor: { primary: 'Studio', secondary: null, icon: Code2 },
  research: { primary: 'Research', secondary: 'Strategy Control', icon: Microscope },
  optimizer: { primary: 'Lab', secondary: 'Optimize', icon: Gauge },
  bots: { primary: 'Bots', secondary: 'Monitor & Automate', icon: Bot },
  library: { primary: 'Import', secondary: 'TradingView Library', icon: Globe2 },
  imports: { primary: 'Debug', secondary: 'Import Diagnostics', icon: Database },
} satisfies Record<WorkspaceTabId, { primary: string; secondary: string | null; icon: typeof Code2 }>

const STARTUP_SCRIPT_LIMIT = 200
const navControlClassName =
  'inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all'

const navControlStateClassName = (active: boolean) =>
  active
    ? 'border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.92)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04),0_8px_18px_hsl(var(--shadow)/0.14)]'
    : 'border border-transparent text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.88)] hover:text-foreground'

const dropdownButtonClassName =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[hsl(var(--surface-soft)/0.55)]'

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
    currentScript,
    setCurrentScript,
    setCode,
    setScripts,
    scriptMetadata,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      code: state.code,
      currentScript: state.currentScript,
      setCurrentScript: state.setCurrentScript,
      setCode: state.setCode,
      setScripts: state.setScripts,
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
  const prevScriptId = useRef(currentScript?.id ?? null)
  const hasAutoRun = useRef(false)
  const navMenusRef = useRef<HTMLDivElement | null>(null)
  const [scriptsReady, setScriptsReady] = useState(false)
  const [openNavMenu, setOpenNavMenu] = useState<'import' | 'debug' | null>(null)
  const [debugMenuEnabled] = useState(() => {
    if (import.meta.env.DEV) return true
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem('pine_debug_ui') === '1'
  })
  const importActive = activeTab === IMPORT_WORKSPACE.id
  const debugActive = DEBUG_WORKSPACES.some((item) => item.id === activeTab)
  const activeTitleMeta = WORKSPACE_TITLE_META[activeTab]
  const ActiveTitleIcon = activeTitleMeta.icon
  const studioScriptTitle =
    scriptMetadata?.title?.trim() || currentScript?.name?.trim() || 'Untitled Script'
  const titleSecondary = activeTab === 'editor' ? studioScriptTitle : activeTitleMeta.secondary

  const handleWorkspaceChange = (tab: WorkspaceTabId) => {
    setOpenNavMenu(null)
    onTabChange(tab)
  }

  useEffect(() => {
    if (!openNavMenu) return

    const handlePointerDown = (event: MouseEvent) => {
      if (navMenusRef.current?.contains(event.target as Node)) return
      setOpenNavMenu(null)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenNavMenu(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [openNavMenu])

  // Reset autorun when a different saved script is loaded, but not on manual code edits.
  useEffect(() => {
    const newId = currentScript?.id ?? null
    if (newId !== prevScriptId.current) {
      prevScriptId.current = newId
      hasAutoRun.current = false
    }
  }, [currentScript])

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

    if (!scriptsReady || !shouldRun || !code) return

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
  }, [activeTab, scriptsReady, symbol, timeframe, code])

  useEffect(() => {
    let cancelled = false
    const applyScripts = (list: ReturnType<typeof toScriptListItems>) => {
      setScripts(list)
    }

    const restoreLastOpenedScript = async () => {
      const latestState = useAppStore.getState()
      if (latestState.currentScript || !latestState.lastOpenedScriptId) return

      const script = await loadScript(latestState.lastOpenedScriptId)
      if (cancelled) return
      setCurrentScript(toScriptListItem(script))
      setCode(script.code)
    }

    const cached = peekCachedScripts()
    if (cached) {
      const items = toScriptListItems(cached)
      applyScripts(items)
      void restoreLastOpenedScript()
      setScriptsReady(true)
    } else {
      setScriptsReady(false)
    }

    void loadScripts({ maxAgeMs: 60 * 1000, limit: STARTUP_SCRIPT_LIMIT })
      .then((list) => {
        if (cancelled) return
        const items = toScriptListItems(list)
        applyScripts(items)
        return restoreLastOpenedScript()
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setScriptsReady(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [setCode, setCurrentScript, setScripts])

  return (
    <header className="relative z-40 border-b border-white/5 px-3 py-2 backdrop-blur-xl sm:px-4">
      <div className="shell-panel flex flex-wrap items-center gap-3 rounded-lg px-3 py-3 sm:px-4 xl:flex-nowrap">
        <div className="flex min-w-[180px] flex-1 items-center gap-3 xl:flex-none">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(180deg,hsl(var(--surface-soft)),hsl(var(--surface)))] text-primary shadow-[0_8px_18px_hsl(var(--shadow)/0.18)]">
            <ActiveTitleIcon size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1
                className="flex min-w-0 items-baseline gap-2 text-base font-semibold text-foreground sm:text-lg"
                title={`${activeTitleMeta.primary} / ${titleSecondary ?? ''}`}
              >
                <span className="shrink-0">{activeTitleMeta.primary}</span>
                {titleSecondary ? (
                  <>
                    <span className="shrink-0 text-sm font-medium text-muted-foreground/70">
                      /
                    </span>
                    <span className="min-w-0 truncate text-sm font-medium text-muted-foreground sm:text-base">
                      {titleSecondary}
                    </span>
                  </>
                ) : null}
              </h1>
            </div>
          </div>
        </div>

        <div
          ref={navMenusRef}
          className="flex w-full flex-wrap items-center gap-2 xl:ml-auto xl:w-auto xl:flex-nowrap"
        >
          <div
            className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.66)] p-1"
            role="tablist"
            aria-label="Primary workspace"
          >
            {MAIN_WORKSPACE_TABS.map((tab) => {
              const isActive = activeTab === tab.id
              const Icon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleWorkspaceChange(tab.id)}
                  title={tab.description}
                  className={cn(navControlClassName, 'shrink-0', navControlStateClassName(isActive))}
                >
                  <Icon size={14} className={isActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenNavMenu((current) => (current === 'import' ? null : 'import'))}
              aria-expanded={openNavMenu === 'import'}
              className={cn(navControlClassName, navControlStateClassName(importActive))}
              title={IMPORT_WORKSPACE.description}
            >
              <Globe2 size={14} className={importActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined} />
              <span>{IMPORT_WORKSPACE.shortLabel}</span>
              <ChevronDown size={13} className={cn('transition-transform', openNavMenu === 'import' && 'rotate-180')} />
            </button>
            {openNavMenu === 'import' ? (
              <div className="absolute left-0 top-[calc(100%+0.5rem)] z-50 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-border/85 bg-[hsl(var(--panel-bg))] p-1.5 shadow-[0_14px_30px_hsl(var(--shadow)/0.26)]">
                <button
                  type="button"
                  onClick={() => handleWorkspaceChange(IMPORT_WORKSPACE.id)}
                  className={dropdownButtonClassName}
                >
                  <Globe2 size={16} className="mt-0.5 shrink-0 text-[hsl(var(--primary)/0.92)]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-foreground">
                      {IMPORT_WORKSPACE.label}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                      {IMPORT_WORKSPACE.description}
                    </span>
                  </span>
                </button>
              </div>
            ) : null}
          </div>

          {debugMenuEnabled || debugActive ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenNavMenu((current) => (current === 'debug' ? null : 'debug'))}
                aria-expanded={openNavMenu === 'debug'}
                className={cn(
                  navControlClassName,
                  debugActive
                    ? navControlStateClassName(true)
                    : 'border border-border/60 bg-transparent text-muted-foreground hover:border-border/80 hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground'
                )}
                title="Internal debug workspaces"
              >
                <Bug size={14} className={debugActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined} />
                <span>Debug</span>
                <ChevronDown size={13} className={cn('transition-transform', openNavMenu === 'debug' && 'rotate-180')} />
              </button>
              {openNavMenu === 'debug' ? (
                <div className="absolute left-0 top-[calc(100%+0.5rem)] z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border/85 bg-[hsl(var(--panel-bg))] p-1.5 shadow-[0_14px_30px_hsl(var(--shadow)/0.26)]">
                  <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Internal tools
                  </div>
                  {DEBUG_WORKSPACES.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleWorkspaceChange(item.id)}
                        className={dropdownButtonClassName}
                      >
                        <Icon size={16} className="mt-0.5 shrink-0 text-[hsl(var(--tv-amber)/0.9)]" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">
                            {item.label}
                          </span>
                          <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                            {item.description}
                          </span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2 xl:ml-2 xl:flex-nowrap">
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
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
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
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                auxPanel === 'monitor'
                  ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                  : 'border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
              }`}
            >
              <Activity size={14} />
              <span>Monitor</span>
            </button>
            <label className="flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-1.5 text-xs text-muted-foreground">
              <span className="hidden sm:inline">Theme</span>
              <Select
                value={themeId}
                onChange={(e) => void setTheme(e.target.value)}
                className="h-auto min-w-[108px] border-none bg-transparent px-0 py-0 text-xs font-medium text-foreground shadow-none focus-visible:ring-0"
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
      </div>
    </header>
  )
}
