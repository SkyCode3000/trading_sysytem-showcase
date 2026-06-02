import { Bug, ChevronDown, Globe2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { appPermissions, hasPermission } from '../../lib/permissions'
import type { WorkspaceTab } from '../../lib/userSettings'
import { canAccessWorkspace } from '../../lib/workspaceAccess'
import { useAuthStore } from '../../store/authStore'
import {
  ADMIN_WORKSPACE,
  DEBUG_WORKSPACES,
  IMPORT_WORKSPACE,
  MAIN_WORKSPACE_TABS,
  dropdownButtonClassName,
  navControlClassName,
  navControlStateClassName,
} from './workspaceNavModel'

type HeaderWorkspaceNavProps = {
  activeTab: WorkspaceTab
  onTabChange: (tab: WorkspaceTab) => void
}

export default function HeaderWorkspaceNav({
  activeTab,
  onTabChange,
}: HeaderWorkspaceNavProps) {
  const { t } = useI18n()
  const navMenusRef = useRef<HTMLDivElement | null>(null)
  const [openNavMenu, setOpenNavMenu] = useState<'import' | 'debug' | null>(null)
  const [debugMenuFlag] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem('pine_debug_ui') === '1'
  })
  const [showcaseMode] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.localStorage.getItem('pine_grid_optimizer_showcase') === '1'
  })
  const user = useAuthStore((state) => state.user)
  const viewer = user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null
  const showAdmin = canAccessWorkspace(viewer, ADMIN_WORKSPACE.id)
  const showImport = canAccessWorkspace(viewer, IMPORT_WORKSPACE.id)
  const importActive = activeTab === IMPORT_WORKSPACE.id
  const debugMenuEnabled =
    debugMenuFlag ||
    Boolean(viewer?.isAdmin) ||
    hasPermission(viewer, appPermissions.system.maintain)
  const visibleDebugWorkspaces = debugMenuEnabled
    ? DEBUG_WORKSPACES.filter((item) => canAccessWorkspace(viewer, item.id))
    : []
  const debugActive = visibleDebugWorkspaces.some((item) => item.id === activeTab)
  const adminActive = activeTab === ADMIN_WORKSPACE.id
  const mainTabs = showcaseMode
    ? MAIN_WORKSPACE_TABS.filter((tab) => tab.id !== 'strategies' && tab.id !== 'bots')
    : MAIN_WORKSPACE_TABS
  const visibleMainTabs = mainTabs.filter((tab) => canAccessWorkspace(viewer, tab.id))
  const AdminIcon = ADMIN_WORKSPACE.icon

  const handleWorkspaceChange = (tab: WorkspaceTab) => {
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

  return (
    <div
      ref={navMenusRef}
      className="flex w-full flex-wrap items-center gap-2 min-[1400px]:w-auto min-[1400px]:flex-nowrap"
    >
      {visibleMainTabs.length > 0 ? (
        <div
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.66)] p-1"
          role="tablist"
          aria-label={t('workspace.primaryNav')}
        >
          {visibleMainTabs.map((tab) => {
            const isActive = activeTab === tab.id
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleWorkspaceChange(tab.id)}
                title={t(tab.descriptionKey)}
                className={cn(navControlClassName, 'shrink-0', navControlStateClassName(isActive))}
              >
                <Icon
                  size={14}
                  className={isActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined}
                />
                <span>{t(tab.labelKey)}</span>
              </button>
            )
          })}
        </div>
      ) : null}

      {showAdmin ? (
        <button
          type="button"
          onClick={() => handleWorkspaceChange(ADMIN_WORKSPACE.id)}
          className={cn(navControlClassName, navControlStateClassName(adminActive))}
          title={t(ADMIN_WORKSPACE.descriptionKey)}
        >
          <AdminIcon
            size={14}
            className={adminActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined}
          />
          <span>{t(ADMIN_WORKSPACE.labelKey)}</span>
        </button>
      ) : null}

      {showImport ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenNavMenu((current) => (current === 'import' ? null : 'import'))}
            aria-expanded={openNavMenu === 'import'}
            className={cn(navControlClassName, navControlStateClassName(importActive))}
            title={t(IMPORT_WORKSPACE.descriptionKey)}
          >
            <Globe2
              size={14}
              className={importActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined}
            />
            <span>
              {IMPORT_WORKSPACE.shortLabelKey
                ? t(IMPORT_WORKSPACE.shortLabelKey)
                : IMPORT_WORKSPACE.shortLabel}
            </span>
            <ChevronDown
              size={13}
              className={cn('transition-transform', openNavMenu === 'import' && 'rotate-180')}
            />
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
                    {t(IMPORT_WORKSPACE.labelKey)}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                    {t(IMPORT_WORKSPACE.descriptionKey)}
                  </span>
                </span>
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {visibleDebugWorkspaces.length > 0 &&
      (!showcaseMode || debugActive) &&
      (debugMenuEnabled || debugActive) ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenNavMenu((current) => (current === 'debug' ? null : 'debug'))}
            aria-expanded={openNavMenu === 'debug'}
            className={cn(
              navControlClassName,
              debugActive
                ? navControlStateClassName(true)
                : 'border border-border/60 bg-transparent text-muted-foreground hover:border-border/80 hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground',
            )}
            title={t('header.debugTitle')}
          >
            <Bug
              size={14}
              className={debugActive ? 'text-[hsl(var(--primary)/0.9)]' : undefined}
            />
            <span>{t('header.debug')}</span>
            <ChevronDown
              size={13}
              className={cn('transition-transform', openNavMenu === 'debug' && 'rotate-180')}
            />
          </button>
          {openNavMenu === 'debug' ? (
            <div className="absolute left-0 top-[calc(100%+0.5rem)] z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-border/85 bg-[hsl(var(--panel-bg))] p-1.5 shadow-[0_14px_30px_hsl(var(--shadow)/0.26)]">
              <div className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                {t('header.internalTools')}
              </div>
              {visibleDebugWorkspaces.map((item) => {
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
                        {t(item.labelKey)}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                        {t(item.descriptionKey)}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
