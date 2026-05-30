import { ChevronRight, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '../i18n'
import { cn } from '../lib/cn'
import { appPermissions, hasPermission } from '../lib/permissions'
import { useResponsiveLayout } from '../lib/responsiveLayout'
import { canOpenSettingsTab, resolveSettingsTab } from '../lib/uiAccess'
import { useAuthStore } from '../store/authStore'
import Modal from './ui/Modal'
import {
  TABS,
  type SettingsTab,
} from './settings/settingsModalConfig'
import {
  AccountSettingsTab,
  AboutSettingsTab,
  AppearanceSettingsTab,
  LlmSettingsTab,
} from './settings/modalTabs'

export type { SettingsTab } from './settings/settingsModalConfig'

export default function SettingsModal({
  onClose,
  initialTab = 'llm',
}: {
  onClose: () => void
  initialTab?: SettingsTab
}) {
  const { t } = useI18n()
  const layout = useResponsiveLayout()
  const user = useAuthStore((state) => state.user)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )
  const availableTabs = useMemo(
    () => TABS.filter((tab) => canOpenSettingsTab(viewer, tab.id)),
    [viewer],
  )
  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    resolveSettingsTab(viewer, initialTab),
  )

  useEffect(() => {
    setActiveTab(resolveSettingsTab(viewer, initialTab))
  }, [initialTab, viewer])

  useEffect(() => {
    if (availableTabs.some((tab) => tab.id === activeTab)) return
    setActiveTab(resolveSettingsTab(viewer, activeTab))
  }, [activeTab, availableTabs, viewer])

  const activeTabMeta =
    availableTabs.find((tab) => tab.id === activeTab) ?? availableTabs[0] ?? null
  const canManageAiSettings = hasPermission(viewer, appPermissions.ai.manage)
  const canUpdateProfile = hasPermission(viewer, appPermissions.profile.update)

  return (
    <Modal
      open
      onClose={onClose}
      overlayClassName="bg-[hsl(var(--shadow)/0.72)] backdrop-blur-md"
      panelClassName="h-[min(860px,calc(100dvh-24px))] w-full max-w-[1120px] overflow-hidden p-0"
      ariaLabelledBy="settings-modal-title"
    >
      <div
        className={cn(
          'flex h-full min-h-0 w-full overflow-hidden',
          layout.isCompact && 'flex-col',
        )}
        data-testid="settings-modal-panel"
      >
        <aside
          className={cn(
            'flex flex-shrink-0 border-border/40 bg-[hsl(var(--surface-soft)/0.14)]',
            layout.isCompact
              ? 'w-full flex-col border-b p-3'
              : 'w-[320px] flex-col border-r p-6',
          )}
        >
          <div
            className={cn(
              'rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.035)]',
              layout.isCompact ? 'mb-3 px-3 py-3' : 'mb-7 px-4 py-4',
            )}
          >
            <h2 id="settings-modal-title" className="text-lg font-semibold text-foreground">
              {t('settings.title')}
            </h2>
            <p className={cn('text-xs leading-5 text-muted-foreground', layout.isCompact ? 'mt-1 line-clamp-2' : 'mt-2')}>
              {t('settings.copy')}
            </p>
          </div>

          <nav
            className={cn(
              'min-h-0',
              layout.isCompact
                ? 'flex gap-2 overflow-x-auto pb-1'
                : 'flex flex-1 flex-col gap-3',
            )}
          >
            {availableTabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg border text-left transition-all',
                    layout.isCompact
                      ? 'min-w-[172px] flex-shrink-0 px-3 py-2.5'
                      : 'w-full px-4 py-3.5',
                    isActive
                      ? 'border-primary/24 bg-[linear-gradient(135deg,hsl(var(--primary)/0.15),hsl(var(--tv-blue)/0.09))] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                      : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.46)] hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'flex shrink-0 items-center justify-center rounded-lg border',
                      layout.isCompact ? 'h-8 w-8' : 'h-10 w-10',
                      isActive
                        ? 'border-primary/18 bg-[hsl(var(--primary)/0.12)] text-primary'
                        : 'border-border/60 bg-[hsl(var(--surface-soft)/0.26)] text-muted-foreground'
                    )}
                  >
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      {t(tab.labelKey)}
                    </span>
                    <span className={cn('mt-1 text-xs leading-5 text-muted-foreground', layout.isCompact ? 'hidden' : 'block')}>
                      {t(tab.descriptionKey)}
                    </span>
                  </span>
                  {isActive && !layout.isCompact ? (
                    <ChevronRight size={15} className="ml-auto shrink-0 text-primary/70" />
                  ) : null}
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className={cn('flex items-start justify-between gap-4 border-b border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.14),transparent)]', layout.isCompact ? 'px-4 py-4' : 'px-7 py-5')}>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/70">
                {t('settings.preferences')}
              </div>
              <h3 className="mt-2 text-xl font-semibold text-foreground">
                {activeTabMeta ? t(activeTabMeta.labelKey) : null}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {activeTabMeta ? t(activeTabMeta.descriptionKey) : null}
              </p>
            </div>
            <button
              type="button"
              aria-label={t('settings.close')}
              onClick={onClose}
              className="rounded-[14px] border border-transparent p-2 text-muted-foreground transition hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
            >
              <X size={18} />
            </button>
          </div>

          <div
            className={cn('flex-1 overflow-y-auto', layout.isCompact ? 'px-4 py-4' : 'px-7 py-6')}
            data-testid="settings-modal-content"
          >
            {activeTab === 'account' ? <AccountSettingsTab /> : null}
            {activeTab === 'llm' ? <LlmSettingsTab canManage={canManageAiSettings} /> : null}
            {activeTab === 'about' ? <AboutSettingsTab /> : null}
            {activeTab === 'appearance' ? (
              <AppearanceSettingsTab canChangeTheme={canUpdateProfile} />
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  )
}
