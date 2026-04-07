import {
  Bell,
  CheckCheck,
  MessageCircleWarning,
  Send,
  Settings2,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import type { NotificationSettingsResponse, UserNotification } from '../lib/api'
import { useNotificationsStore } from '../store/notificationsStore'
import Button from './ui/Button'
import Input from './ui/Input'
import Switch from './ui/Switch'

type NotificationsPanelProps = {
  onClose?: () => void
}

type TabId = 'inbox' | 'channels'

type SettingsDraft = {
  in_app_enabled: boolean
  telegram_enabled: boolean
  telegram_chat_id: string
  strategy_compile_enabled: boolean
  optimizer_enabled: boolean
  bot_status_enabled: boolean
}

const TABS: { id: TabId; label: string; icon: typeof Bell }[] = [
  { id: 'inbox', label: 'Inbox', icon: Bell },
  { id: 'channels', label: 'Delivery', icon: Settings2 },
]

const defaultDraft = (settings: NotificationSettingsResponse | null): SettingsDraft => ({
  in_app_enabled: settings?.in_app_enabled ?? true,
  telegram_enabled: settings?.telegram_enabled ?? false,
  telegram_chat_id: settings?.telegram_chat_id ?? '',
  strategy_compile_enabled: settings?.strategy_compile_enabled ?? true,
  optimizer_enabled: settings?.optimizer_enabled ?? true,
  bot_status_enabled: settings?.bot_status_enabled ?? true,
})

const formatRelativeTime = (timestamp: number) => {
  const diffMs = Date.now() - timestamp
  const diffSec = Math.max(0, Math.round(diffMs / 1000))
  if (diffSec < 10) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.round(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.round(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.round(diffHours / 24)
  if (diffDays < 7) return `${diffDays}d ago`
  return new Date(timestamp).toLocaleString()
}

const severityStyles: Record<string, string> = {
  success:
    'border-[hsl(var(--tv-green)/0.25)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]',
  warning:
    'border-amber-400/20 bg-amber-400/10 text-amber-200',
  error:
    'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
  info: 'border-primary/20 bg-primary/10 text-primary/90',
}

function NotificationCard({
  notification,
  onRead,
}: {
  notification: UserNotification
  onRead: (id: string) => void
}) {
  const unread = !notification.read_at
  const toneClass = severityStyles[notification.severity] ?? severityStyles.info

  return (
    <div
      className={`rounded-[16px] border px-4 py-3 transition-colors ${
        unread
          ? 'border-border/70 bg-[hsl(var(--surface-soft)/0.34)]'
          : 'border-border/45 bg-[hsl(var(--surface-soft)/0.16)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 inline-flex min-w-[68px] items-center justify-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${toneClass}`}
        >
          {notification.severity}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">
                {notification.title}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {formatRelativeTime(notification.created_at)}
              </div>
            </div>
            {unread ? (
              <button
                type="button"
                onClick={() => onRead(notification.id)}
                className="rounded-full border border-primary/20 px-2.5 py-1 text-[11px] font-medium text-primary transition hover:bg-primary/10"
              >
                Mark read
              </button>
            ) : (
              <div className="text-[11px] text-muted-foreground">Read</div>
            )}
          </div>
          <div className="mt-2 text-sm leading-6 text-foreground/90">{notification.message}</div>
        </div>
      </div>
    </div>
  )
}

export default function NotificationsPanel({ onClose }: NotificationsPanelProps) {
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
    shallow
  )
  const [draft, setDraft] = useState<SettingsDraft>(() => defaultDraft(settings))
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    setDraft(defaultDraft(settings))
  }, [settings])

  const hasUnread = unreadCount > 0
  const telegramReady = Boolean(
    settings?.telegram_available &&
      draft.telegram_enabled &&
      draft.telegram_chat_id.trim().length > 0
  )

  const statsLabel = useMemo(() => {
    if (!notifications.length) return 'No notifications yet'
    return `${notifications.length} total`
  }, [notifications.length])

  const handleSave = async () => {
    setFeedback(null)
    const saved = await saveSettings({
      in_app_enabled: draft.in_app_enabled,
      telegram_enabled: draft.telegram_enabled,
      telegram_chat_id: draft.telegram_chat_id.trim() || null,
      strategy_compile_enabled: draft.strategy_compile_enabled,
      optimizer_enabled: draft.optimizer_enabled,
      bot_status_enabled: draft.bot_status_enabled,
    })
    if (saved) {
      setFeedback('Notification settings saved.')
    }
  }

  const handleSendTest = async () => {
    setFeedback(null)
    const delivered = await sendTestTelegram()
    if (delivered) {
      setFeedback('Telegram test message sent.')
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-shrink-0 items-center gap-3 border-b border-border/50 px-3 py-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] text-primary/90">
          <Bell size={15} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold text-foreground">Notifications</div>
          <div className="text-[11px] text-muted-foreground">
            {hasUnread ? `${unreadCount} unread` : statsLabel}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Hide notifications"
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
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="mb-3 rounded-[16px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-destructive">
            <div className="flex items-start justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={clearError}
                className="rounded-full border border-[hsl(var(--tv-red)/0.35)] px-2.5 py-1 text-[11px] text-destructive transition hover:bg-[hsl(var(--tv-red)/0.18)]"
              >
                Close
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
          <>
            <div className="mb-3 flex items-center justify-between gap-3 rounded-[16px] border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-3">
              <div>
                <div className="text-sm font-semibold text-foreground">Activity inbox</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Strategy compile, optimizer and bot events land here.
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void markAllRead()}
                disabled={!hasUnread}
              >
                <CheckCheck size={14} />
                Mark all read
              </Button>
            </div>

            {isLoading && notifications.length === 0 ? (
              <div className="rounded-[18px] border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-5 text-sm text-muted-foreground">
                Loading notifications...
              </div>
            ) : notifications.length === 0 ? (
              <div className="rounded-[18px] border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-5 py-8 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[14px] bg-[linear-gradient(135deg,hsl(var(--primary)/0.18),hsl(var(--tv-blue)/0.1))] text-primary">
                  <MessageCircleWarning size={18} />
                </div>
                <div className="mt-3 text-sm font-semibold text-foreground">Inbox is empty</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  New compile, optimizer and bot status updates will appear here.
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {notifications.map((notification) => (
                  <NotificationCard
                    key={notification.id}
                    notification={notification}
                    onRead={(id) => void markRead(id)}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <section className="rounded-[16px] border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="text-sm font-semibold text-foreground">Channels</div>
              <div className="mt-3 space-y-3">
                <Switch
                  checked={draft.in_app_enabled}
                  onChange={(checked) =>
                    setDraft((current) => ({ ...current, in_app_enabled: checked }))
                  }
                  label="In-app inbox and unread badge"
                />
                <Switch
                  checked={draft.telegram_enabled}
                  onChange={(checked) =>
                    setDraft((current) => ({ ...current, telegram_enabled: checked }))
                  }
                  label="Telegram delivery"
                />
              </div>
            </section>

            <section className="rounded-[16px] border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="text-sm font-semibold text-foreground">Events</div>
              <div className="mt-3 space-y-3">
                <Switch
                  checked={draft.strategy_compile_enabled}
                  onChange={(checked) =>
                    setDraft((current) => ({
                      ...current,
                      strategy_compile_enabled: checked,
                    }))
                  }
                  label="Saved strategy compile results"
                />
                <Switch
                  checked={draft.optimizer_enabled}
                  onChange={(checked) =>
                    setDraft((current) => ({ ...current, optimizer_enabled: checked }))
                  }
                  label="Optimizer queue, start, finish and failure"
                />
                <Switch
                  checked={draft.bot_status_enabled}
                  onChange={(checked) =>
                    setDraft((current) => ({ ...current, bot_status_enabled: checked }))
                  }
                  label="Bot start, stop and error states"
                />
              </div>
            </section>

            <section className="rounded-[16px] border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">Telegram</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Deliver background alerts outside the app.
                  </div>
                </div>
                <div
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    settings?.telegram_available
                      ? 'border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                      : 'border-border/60 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground'
                  }`}
                >
                  {settings?.telegram_available ? 'Ready' : 'Backend setup required'}
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-foreground">
                    Chat ID
                  </label>
                  <Input
                    value={draft.telegram_chat_id}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        telegram_chat_id: event.target.value,
                      }))
                    }
                    placeholder="e.g. 123456789"
                    disabled={!settings?.telegram_available}
                  />
                  <div className="mt-1 text-xs text-muted-foreground">
                    Укажите chat id пользователя или канала, куда бот должен слать уведомления.
                  </div>
                </div>

                {!settings?.telegram_available ? (
                  <div className="rounded-[14px] border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                    Backend must expose `PINE_TELEGRAM_BOT_TOKEN` before Telegram delivery can work.
                  </div>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleSave()}
                  disabled={isSavingSettings}
                >
                  {isSavingSettings ? 'Saving...' : 'Save settings'}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleSendTest()}
                  disabled={!telegramReady || isTestingTelegram}
                >
                  <Send size={14} />
                  {isTestingTelegram ? 'Sending...' : 'Send test'}
                </Button>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
