import { Bell, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import type { SettingsTab } from './SettingsModal'
import { useI18n } from '../i18n'
import { useNotificationsStore } from '../store/notificationsStore'
import NotificationsDeliveryPanel from './notifications/NotificationsDeliveryPanel'
import NotificationsInbox from './notifications/NotificationsInbox'
import { TABS, defaultDraft } from './notifications/notificationSettings'
import type { SettingsDraft, TabId } from './notifications/notificationTypes'

type NotificationsPanelProps = {
  onClose?: () => void
  onOpenSettings?: (tab: SettingsTab) => void
}

export default function NotificationsPanel({
  onClose,
  onOpenSettings,
}: NotificationsPanelProps) {
  const { t } = useI18n()
  const [activeTab, setActiveTab] = useState<TabId>('inbox')
  const {
    notifications,
    unreadCount,
    settings,
    isLoading,
    isSavingSettings,
    isTestingTelegram,
    error,
    clearError,
    markRead,
    markAllRead,
    saveSettings,
    sendTestTelegram,
  } = useNotificationsStore(
    (state) => ({
      notifications: state.notifications,
      unreadCount: state.unreadCount,
      settings: state.settings,
      isLoading: state.isLoading,
      isSavingSettings: state.isSavingSettings,
      isTestingTelegram: state.isTestingTelegram,
      error: state.error,
      clearError: state.clearError,
      markRead: state.markRead,
      markAllRead: state.markAllRead,
      saveSettings: state.saveSettings,
      sendTestTelegram: state.sendTestTelegram,
    }),
    shallow,
  )
  const [draft, setDraft] = useState<SettingsDraft>(() => defaultDraft(settings))
  const [feedback, setFeedback] = useState<string | null>(null)
  const notificationItems = notifications ?? []
  const safeUnreadCount = unreadCount ?? 0

  useEffect(() => {
    setDraft(defaultDraft(settings))
  }, [settings])

  const hasUnread = safeUnreadCount > 0
  const telegramReady = Boolean(
    settings?.channels?.telegram_available &&
      draft.channels.telegram_enabled &&
      draft.channels.telegram_chat_id.trim().length > 0,
  )
  const enabledEventCount = useMemo(() => Object.values(draft.events).filter(Boolean).length, [draft.events])
  const enabledGroupCount = useMemo(() => Object.values(draft.groups).filter(Boolean).length, [draft.groups])
  const statsLabel = useMemo(() => {
    if (!notificationItems.length) return t('notifications.noNotifications')
    return t('notifications.total', { count: notificationItems.length })
  }, [notificationItems.length, t])

  const handleSave = async () => {
    setFeedback(null)
    const saved = await saveSettings({
      channels: {
        in_app_enabled: draft.channels.in_app_enabled,
        telegram_enabled: draft.channels.telegram_enabled,
        telegram_chat_id: draft.channels.telegram_chat_id.trim() || null,
      },
      groups: {
        script_compile_enabled: draft.groups.script_compile_enabled,
        optimizer_enabled: draft.groups.optimizer_enabled,
        bot_status_enabled: draft.groups.bot_status_enabled,
      },
      events: { ...draft.events },
    })
    if (saved) {
      setFeedback(t('notifications.settingsSaved'))
    }
  }

  const handleSendTest = async () => {
    setFeedback(null)
    const delivered = await sendTestTelegram()
    if (delivered) {
      setFeedback(t('notifications.testSent'))
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-shrink-0 items-center gap-3 border-b border-border/50 px-3 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] text-primary/90">
          <Bell size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-foreground">{t('notifications.title')}</div>
          <div className="text-[11px] text-muted-foreground">{hasUnread ? t('notifications.unread', { count: safeUnreadCount }) : statsLabel}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={t('notifications.hide')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground transition-all hover:border-primary/18 hover:text-foreground"
        >
          <X size={15} />
        </button>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 border-b border-border/40 px-3 py-2">
        <div className="flex flex-1 items-center gap-1 rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] p-0.5">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-[9px] px-3 py-1.5 text-[12px] font-medium transition-all ${
                  isActive
                    ? 'bg-[hsl(var(--background)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)]'
                    : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.58)] hover:text-foreground'
                }`}
              >
                <Icon size={14} />
                <span>{tab.id === 'inbox' ? t('notifications.inboxTab') : t('notifications.deliveryTab')}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div data-testid="notifications-panel-scroll" className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="mb-3 rounded-[16px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-destructive">
            <div className="flex items-start justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={clearError}
                className="rounded-full border border-[hsl(var(--tv-red)/0.35)] px-2.5 py-1 text-[11px] text-destructive transition hover:bg-[hsl(var(--tv-red)/0.18)]"
              >
                {t('common.close')}
              </button>
            </div>
          </div>
        ) : null}

        {feedback ? (
          <div className="mb-3 rounded-[16px] border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
            {feedback}
          </div>
        ) : null}

        {activeTab === 'inbox' ? (
          <NotificationsInbox
            notifications={notificationItems}
            isLoading={isLoading}
            hasUnread={hasUnread}
            onMarkAllRead={() => void markAllRead()}
            onMarkRead={(id) => void markRead(id)}
          />
        ) : (
          <NotificationsDeliveryPanel
            draft={draft}
            setDraft={setDraft}
            settings={settings}
            enabledEventCount={enabledEventCount}
            enabledGroupCount={enabledGroupCount}
            telegramReady={telegramReady}
            isTestingTelegram={isTestingTelegram}
            isSavingSettings={isSavingSettings}
            onOpenSettings={onOpenSettings}
            onSendTest={() => void handleSendTest()}
            onSave={() => void handleSave()}
          />
        )}
      </div>
    </div>
  )
}
