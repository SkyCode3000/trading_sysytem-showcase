import { Activity, Bell, MessageSquareText, Route, Send, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { appPermissions, hasPermission } from '../../lib/permissions'
import {
  canManageNotifications,
  canManageTelegramAutomation,
  canReadDelivery,
  canReadNotifications,
} from '../../lib/uiAccess'
import { useGlobalErrorBridge } from '../../lib/useGlobalErrorBridge'
import { useAuthStore } from '../../store/authStore'
import { useNotificationsStore } from '../../store/notificationsStore'
import DeliveryMonitorPanel from '../notifications/DeliveryMonitorPanel'
import NotificationDeliveryFooter from '../notifications/NotificationDeliveryFooter'
import { defaultDraft, telegramSourceLabel } from '../notifications/notificationSettings'
import type { SettingsDraft } from '../notifications/notificationTypes'
import { TelegramSettingsTab } from '../settings/modalTabs'
import TelegramControlSurface from '../settings/modalTabs/TelegramControlSurface'
import TelegramTemplateStudio from '../settings/modalTabs/TelegramTemplateStudio'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Switch from '../ui/Switch'

type TelegramWorkspaceTab = 'overview' | 'routing' | 'templates' | 'monitor'

export default function TelegramWorkspace() {
  const { t } = useI18n()
  const user = useAuthStore((state) => state.user)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )
  const {
    settings,
    isSavingSettings,
    isTestingTelegram,
    error,
    clearError,
    saveSettings,
    sendTestTelegram,
  } = useNotificationsStore(
    (state) => ({
      settings: state.settings,
      isSavingSettings: state.isSavingSettings,
      isTestingTelegram: state.isTestingTelegram,
      error: state.error,
      clearError: state.clearError,
      saveSettings: state.saveSettings,
      sendTestTelegram: state.sendTestTelegram,
    }),
    shallow,
  )
  const [draft, setDraft] = useState<SettingsDraft>(() => defaultDraft(settings))
  const [feedback, setFeedback] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TelegramWorkspaceTab>('overview')
  const canEditTelegramSettings =
    hasPermission(viewer, appPermissions.telegram.read) ||
    hasPermission(viewer, appPermissions.telegram.manage)
  const canControlTelegram = hasPermission(viewer, appPermissions.telegram.control)
  const canSendTemplateTests = hasPermission(viewer, appPermissions.delivery.send)
  const canEditNotificationSettings = canManageNotifications(viewer)
  const canOpenAutomation = canManageTelegramAutomation(viewer)
  const canOpenDeliveryMonitor = canReadDelivery(viewer)
  const canOpenRouting = canReadNotifications(viewer)
  const availableTabs = useMemo(
    () =>
      [
        { id: 'overview' as const, label: t('workspace.telegram.tabs.overview'), icon: ShieldCheck },
        canOpenRouting
          ? { id: 'routing' as const, label: t('workspace.telegram.tabs.routing'), icon: Route }
          : null,
        { id: 'templates' as const, label: t('workspace.telegram.tabs.templates'), icon: MessageSquareText },
        canOpenDeliveryMonitor
          ? { id: 'monitor' as const, label: t('workspace.telegram.tabs.monitor'), icon: Activity }
          : null,
      ].filter((tab): tab is {
        id: TelegramWorkspaceTab
        label: string
        icon: LucideIcon
      } => Boolean(tab)),
    [canOpenDeliveryMonitor, canOpenRouting, t],
  )

  useGlobalErrorBridge(error, clearError)

  useEffect(() => {
    if (availableTabs.some((tab) => tab.id === activeTab)) return
    setActiveTab(availableTabs[0]?.id ?? 'overview')
  }, [activeTab, availableTabs])

  useEffect(() => {
    setDraft(defaultDraft(settings))
  }, [settings])

  const telegramReady = Boolean(
    settings?.channels?.telegram_available &&
      draft.channels.telegram_enabled &&
      draft.channels.telegram_chat_id.trim().length > 0,
  )
  const enabledEventCount = useMemo(() => Object.values(draft.events).filter(Boolean).length, [draft.events])
  const enabledGroupCount = useMemo(() => Object.values(draft.groups).filter(Boolean).length, [draft.groups])

  const handleSave = async () => {
    setFeedback(null)
    const saved = await saveSettings({
      channels: {
        in_app_enabled: draft.channels.in_app_enabled,
        telegram_enabled: draft.channels.telegram_enabled,
        telegram_chat_id: draft.channels.telegram_chat_id.trim() || null,
      },
      groups: { ...draft.groups },
      events: { ...draft.events },
    })
    if (saved) setFeedback(t('notifications.settingsSaved'))
  }

  const handleSendTest = async () => {
    setFeedback(null)
    const delivered = await sendTestTelegram()
    if (delivered) setFeedback(t('notifications.testSent'))
  }

  return (
    <main className="flex-1 overflow-y-auto px-3 pb-6 sm:px-4 [scrollbar-gutter:stable] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border/70 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2">
      <div className="w-full space-y-4">
        <div className="sticky top-0 z-10 overflow-x-auto border-b border-border/50 bg-background/94 py-3 backdrop-blur">
          <div className="inline-flex min-w-max flex-nowrap gap-1 rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] p-1">
            {availableTabs.map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-muted-foreground transition',
                    active
                      ? 'border border-primary/24 bg-[hsl(var(--primary)/0.13)] text-[hsl(var(--primary))] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.05)]'
                      : 'hover:bg-[hsl(var(--surface-soft)/0.48)] hover:text-foreground',
                  )}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              )
            })}
          </div>
        </div>

        {feedback ? (
          <div className="rounded-[16px] border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
            {feedback}
          </div>
        ) : null}

        {activeTab === 'overview' ? (
          <TelegramSettingsTab
            canManageTelegram={canEditTelegramSettings}
            showTemplates={false}
            showControl={false}
          />
        ) : null}

        {activeTab === 'routing' && canOpenRouting ? (
          <div className="space-y-4">
            <div className="shell-panel rounded-lg p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Route size={16} className="text-primary" />
                    {t('workspace.telegram.routingTitle')}
                  </div>
                  <div className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
                    {t('workspace.telegram.routingCopy')}
                  </div>
                </div>
                <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {telegramSourceLabel(t, settings?.channels?.telegram_source)}
                </div>
              </div>
            </div>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Bell size={15} className="text-primary" />
                    Telegram
                  </div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t('notifications.telegramCopy')}
                  </div>
                </div>
                <Switch
                  checked={draft.channels.telegram_enabled}
                  disabled={!canEditNotificationSettings}
                  onChange={(checked) => {
                    if (!canEditNotificationSettings) return
                    setDraft((current) => ({
                      ...current,
                      channels: { ...current.channels, telegram_enabled: checked },
                    }))
                  }}
                />
              </div>
            </section>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">{t('notifications.telegramRouting')}</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t('notifications.telegramRoutingCopy')}
                  </div>
                </div>
                <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {telegramSourceLabel(t, settings?.channels?.telegram_source)}
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-foreground">{t('notifications.chatId')}</label>
                  <Input
                    value={draft.channels.telegram_chat_id}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        channels: {
                          ...current.channels,
                          telegram_chat_id: event.target.value,
                        },
                      }))
                    }
                    placeholder="e.g. 123456789"
                    disabled={!settings?.channels?.telegram_available || !canEditNotificationSettings}
                  />
                  <div className="mt-2 text-xs leading-5 text-muted-foreground">
                    {t('notifications.chatIdHelp')}
                  </div>
                </div>

                {!settings?.channels?.telegram_available ? (
                  <div className="rounded-[14px] border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                    {t('notifications.telegramUnavailable')}
                  </div>
                ) : null}

                {canEditNotificationSettings ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" size="sm" onClick={() => void handleSendTest()} disabled={!telegramReady || isTestingTelegram}>
                      <Send size={14} />
                      {isTestingTelegram ? t('notifications.sending') : t('notifications.sendTest')}
                    </Button>
                  </div>
                ) : null}
              </div>
            </section>

            {canEditNotificationSettings ? (
              <NotificationDeliveryFooter
                enabledEventCount={enabledEventCount}
                enabledGroupCount={enabledGroupCount}
                isSavingSettings={isSavingSettings}
                onSave={() => void handleSave()}
              />
            ) : null}
          </div>
        ) : null}

        {activeTab === 'templates' ? (
          <div className="space-y-4">
            <div className="shell-panel rounded-lg p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <MessageSquareText size={16} className="text-primary" />
                    {t('settings.telegram.templates.title')}
                  </div>
                  <div className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
                    {t('settings.telegram.templates.note')}
                  </div>
                </div>
              </div>
            </div>
            <TelegramTemplateStudio canSendTest={canSendTemplateTests} />
            {canOpenAutomation && canControlTelegram ? (
              <details className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-4">
                <summary className="cursor-pointer text-sm font-semibold text-foreground">
                  {t('workspace.telegram.automationTitle')}
                </summary>
                <div className="mt-4">
                  <TelegramControlSurface />
                </div>
              </details>
            ) : null}
          </div>
        ) : null}

        {activeTab === 'monitor' && canOpenDeliveryMonitor ? <DeliveryMonitorPanel /> : null}
      </div>
    </main>
  )
}
