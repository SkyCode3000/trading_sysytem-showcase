import { shallow } from 'zustand/shallow'
import type { AuxPanel, WorkspaceTab } from '../lib/userSettings'
import { canChangeTheme, canOpenAuxPanel } from '../lib/uiAccess'
import { useI18n } from '../i18n'
import { useAppStore } from '../store/appStore'
import { useAuthStore } from '../store/authStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { useThemeStore } from '../store/themeStore'
import HeaderActions from './header/HeaderActions'
import HeaderWorkspaceNav from './header/HeaderWorkspaceNav'
import { useHeaderScripts } from './header/useHeaderScripts'
import { WORKSPACE_TITLE_META } from './header/workspaceNavModel'

type HeaderProps = {
  activeTab: WorkspaceTab
  onTabChange: (tab: WorkspaceTab) => void
  auxPanel?: AuxPanel
  onToggleNotificationsPanel?: () => void
  onToggleAiPanel?: () => void
  onToggleMonitorPanel?: () => void
  onOpenSettings?: () => void
}

export default function Header({
  activeTab,
  onTabChange,
  auxPanel,
  onToggleNotificationsPanel,
  onToggleAiPanel,
  onToggleMonitorPanel,
  onOpenSettings,
}: HeaderProps) {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)
  const viewer = user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null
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

  useHeaderScripts({
    activeTab,
    code,
    currentScriptId: currentScript?.id ?? null,
    setCode,
    setCurrentScript,
    setScripts,
    symbol,
    timeframe,
  })

  const activeTitleMeta = WORKSPACE_TITLE_META[activeTab]
  const ActiveTitleIcon = activeTitleMeta.icon
  const studioScriptTitle =
    scriptMetadata?.title?.trim() || currentScript?.name?.trim() || t('workspace.untitledScript')
  const titlePrimary = t(activeTitleMeta.primaryKey)
  const titleSecondary =
    activeTab === 'studio'
      ? studioScriptTitle
      : 'secondaryKey' in activeTitleMeta && activeTitleMeta.secondaryKey
        ? t(activeTitleMeta.secondaryKey)
        : activeTitleMeta.secondary

  return (
    <header className="relative z-40 border-b border-white/5 px-3 py-2 backdrop-blur-xl sm:px-4">
      <div className="shell-panel flex flex-wrap items-center gap-3 rounded-lg px-3 py-3 sm:px-4 min-[1400px]:flex-nowrap">
        <div className="flex min-w-[180px] flex-1 items-center gap-3 min-[1400px]:flex-none">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[linear-gradient(180deg,hsl(var(--surface-soft)),hsl(var(--surface)))] text-primary shadow-[0_8px_18px_hsl(var(--shadow)/0.18)]">
            <ActiveTitleIcon size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <h1
                className="flex min-w-0 items-baseline gap-2 text-base font-semibold text-foreground sm:text-lg"
                title={`${titlePrimary} / ${titleSecondary ?? ''}`}
              >
                <span className="shrink-0">{titlePrimary}</span>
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

        <div className="flex w-full flex-wrap items-center gap-2 min-[1400px]:ml-auto min-[1400px]:w-auto min-[1400px]:flex-nowrap">
          <HeaderWorkspaceNav activeTab={activeTab} onTabChange={onTabChange} />
          <div className="min-[1400px]:ml-2">
            <HeaderActions
              auxPanel={auxPanel}
              unreadCount={unreadCount}
              themeId={themeId}
              themes={themes}
              onToggleNotificationsPanel={onToggleNotificationsPanel}
              onToggleAiPanel={onToggleAiPanel}
              onToggleMonitorPanel={onToggleMonitorPanel}
              onOpenSettings={onOpenSettings}
              onSetTheme={(nextThemeId) => void setTheme(nextThemeId)}
              showAi={canOpenAuxPanel(viewer, 'ai')}
              showMonitor={canOpenAuxPanel(viewer, 'monitor')}
              showNotifications={canOpenAuxPanel(viewer, 'notifications')}
              showTheme={canChangeTheme(viewer)}
            />
          </div>
        </div>
      </div>
    </header>
  )
}
