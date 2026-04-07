import {
  Bell,
  Bot,
  CheckCheck,
  Code2,
  ExternalLink,
  Gauge,
  MessageCircleWarning,
  Send,
  Settings2,
  Workflow,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import type { NotificationSettingsResponse, UserNotification } from '../lib/api'
import type { SettingsTab } from './SettingsModal'
import { useNotificationsStore } from '../store/notificationsStore'
import Button from './ui/Button'
import Input from './ui/Input'
import Switch from './ui/Switch'

type NotificationsPanelProps = {
  onClose?: () => void
  onOpenSettings?: (tab: SettingsTab) => void
}

type TabId = 'inbox' | 'channels'

type SettingsDraft = {
  channels: {
    in_app_enabled: boolean
    telegram_enabled: boolean
    telegram_chat_id: string
  }
  groups: {
    strategy_compile_enabled: boolean
    optimizer_enabled: boolean
    bot_status_enabled: boolean
  }
  events: {
    strategy_compile_queued_enabled: boolean
    strategy_compile_started_enabled: boolean
    strategy_compile_completed_enabled: boolean
    strategy_compile_failed_enabled: boolean
    optimizer_queued_enabled: boolean
    optimizer_started_enabled: boolean
    optimizer_canceling_enabled: boolean
    optimizer_completed_enabled: boolean
    optimizer_failed_enabled: boolean
    optimizer_canceled_enabled: boolean
    bot_running_enabled: boolean
    bot_stopped_enabled: boolean
    bot_error_enabled: boolean
  }
}

type GroupKey = keyof SettingsDraft['groups']
type EventKey = keyof SettingsDraft['events']

type GroupDefinition = {
  id: string
  title: string
  description: string
  icon: typeof Bell
  groupKey: GroupKey
  events: Array<{
    key: EventKey
    label: string
    description: string
  }>
}

const TABS: { id: TabId; label: string; icon: typeof Bell }[] = [
  { id: 'inbox', label: 'Inbox', icon: Bell },
  { id: 'channels', label: 'Delivery', icon: Settings2 },
]

const GROUP_DEFINITIONS: GroupDefinition[] = [
  {
    id: 'strategy_compile',
    title: 'Strategy compile',
    description: 'Saved strategy compilation and artifact readiness',
    icon: Code2,
    groupKey: 'strategy_compile_enabled',
    events: [
      {
        key: 'strategy_compile_queued_enabled',
        label: 'Queued',
        description: 'When a saved strategy is placed into the compile queue',
      },
      {
        key: 'strategy_compile_started_enabled',
        label: 'Started',
        description: 'When background compilation actually begins',
      },
      {
        key: 'strategy_compile_completed_enabled',
        label: 'Completed',
        description: 'When IR and GPU artifacts finish successfully',
      },
      {
        key: 'strategy_compile_failed_enabled',
        label: 'Failed',
        description: 'When compile or artifact export ends with an error',
      },
    ],
  },
  {
    id: 'optimizer',
    title: 'Optimizer',
    description: 'Queueing, execution and long-running optimizer lifecycle',
    icon: Gauge,
    groupKey: 'optimizer_enabled',
    events: [
      {
        key: 'optimizer_queued_enabled',
        label: 'Queued',
        description: 'When a run waits for capacity or a scheduled slot',
      },
      {
        key: 'optimizer_started_enabled',
        label: 'Started',
        description: 'When the optimizer begins execution',
      },
      {
        key: 'optimizer_canceling_enabled',
        label: 'Canceling',
        description: 'When a cancel request was accepted and is being processed',
      },
      {
        key: 'optimizer_completed_enabled',
        label: 'Completed',
        description: 'When all configurations finish successfully',
      },
      {
        key: 'optimizer_failed_enabled',
        label: 'Failed',
        description: 'When a run ends because of an execution error',
      },
      {
        key: 'optimizer_canceled_enabled',
        label: 'Canceled',
        description: 'When the run is fully canceled and closed',
      },
    ],
  },
  {
    id: 'bots',
    title: 'Bots',
    description: 'Runtime state changes for live and background bots',
    icon: Bot,
    groupKey: 'bot_status_enabled',
    events: [
      {
        key: 'bot_running_enabled',
        label: 'Started',
        description: 'When a bot loop becomes active',
      },
      {
        key: 'bot_stopped_enabled',
        label: 'Stopped',
        description: 'When a bot stops and reports final stats',
      },
      {
        key: 'bot_error_enabled',
        label: 'Error',
        description: 'When a bot switches into an error state',
      },
    ],
  },
]

const CATEGORY_LABELS: Record<string, string> = {
  strategy_compile: 'Compile',
  optimizer: 'Optimizer',
  bot_status: 'Bot',
}

const defaultDraft = (settings: NotificationSettingsResponse | null): SettingsDraft => ({
  channels: {
    in_app_enabled: settings?.channels.in_app_enabled ?? true,
    telegram_enabled: settings?.channels.telegram_enabled ?? false,
    telegram_chat_id: settings?.channels.telegram_chat_id ?? '',
  },
  groups: {
    strategy_compile_enabled: settings?.groups.strategy_compile_enabled ?? true,
    optimizer_enabled: settings?.groups.optimizer_enabled ?? true,
    bot_status_enabled: settings?.groups.bot_status_enabled ?? true,
  },
  events: {
    strategy_compile_queued_enabled: settings?.events.strategy_compile_queued_enabled ?? false,
    strategy_compile_started_enabled: settings?.events.strategy_compile_started_enabled ?? false,
    strategy_compile_completed_enabled:
      settings?.events.strategy_compile_completed_enabled ?? true,
    strategy_compile_failed_enabled: settings?.events.strategy_compile_failed_enabled ?? true,
    optimizer_queued_enabled: settings?.events.optimizer_queued_enabled ?? true,
    optimizer_started_enabled: settings?.events.optimizer_started_enabled ?? true,
    optimizer_canceling_enabled: settings?.events.optimizer_canceling_enabled ?? true,
    optimizer_completed_enabled: settings?.events.optimizer_completed_enabled ?? true,
    optimizer_failed_enabled: settings?.events.optimizer_failed_enabled ?? true,
    optimizer_canceled_enabled: settings?.events.optimizer_canceled_enabled ?? true,
    bot_running_enabled: settings?.events.bot_running_enabled ?? true,
    bot_stopped_enabled: settings?.events.bot_stopped_enabled ?? true,
    bot_error_enabled: settings?.events.bot_error_enabled ?? true,
  },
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
  warning: 'border-amber-400/20 bg-amber-400/10 text-amber-200',
  error:
    'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
  info: 'border-primary/20 bg-primary/10 text-primary/90',
}

const telegramSourceLabel = (source: string | undefined) => {
  if (source === 'personal_bot') return 'Personal bot'
  if (source === 'workspace_default') return 'Workspace default'
  return 'Not configured'
}

function SummaryCard({
  title,
  value,
  detail,
}: {
  title: string
  value: string
  detail: string
}) {
  return (
    <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
      <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </div>
      <div className="mt-2 text-lg font-semibold text-foreground">{value}</div>
      <div className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</div>
    </div>
  )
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
  const categoryLabel = CATEGORY_LABELS[notification.category] ?? notification.category

  return (
    <div
      className={`rounded-[18px] border px-4 py-4 transition-colors ${
        unread
          ? 'border-border/70 bg-[hsl(var(--surface-soft)/0.34)]'
          : 'border-border/45 bg-[hsl(var(--surface-soft)/0.16)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="space-y-2">
          <div
            className={`inline-flex min-w-[76px] items-center justify-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${toneClass}`}
          >
            {notification.severity}
          </div>
          <div className="inline-flex items-center justify-center rounded-full border border-border/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {categoryLabel}
          </div>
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

export default function NotificationsPanel({
  onClose,
  onOpenSettings,
}: NotificationsPanelProps) {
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
    settings?.channels.telegram_available &&
      draft.channels.telegram_enabled &&
      draft.channels.telegram_chat_id.trim().length > 0
  )
  const enabledEventCount = useMemo(
    () => Object.values(draft.events).filter(Boolean).length,
    [draft.events]
  )
  const enabledGroupCount = useMemo(
    () => Object.values(draft.groups).filter(Boolean).length,
    [draft.groups]
  )
  const statsLabel = useMemo(() => {
    if (!notifications.length) return 'No notifications yet'
    return `${notifications.length} total`
  }, [notifications.length])

  const handleSave = async () => {
    setFeedback(null)
    const saved = await saveSettings({
      channels: {
        in_app_enabled: draft.channels.in_app_enabled,
        telegram_enabled: draft.channels.telegram_enabled,
        telegram_chat_id: draft.channels.telegram_chat_id.trim() || null,
      },
      groups: {
        strategy_compile_enabled: draft.groups.strategy_compile_enabled,
        optimizer_enabled: draft.groups.optimizer_enabled,
        bot_status_enabled: draft.groups.bot_status_enabled,
      },
      events: { ...draft.events },
    })
    if (saved) {
      setFeedback('Notification delivery settings saved.')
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
                  Compile, optimizer and bot events land here after delivery rules are applied.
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
                  New alerts will appear here once matching events occur.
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
            <section className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.95))] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">Delivery control center</div>
                  <div className="mt-1 text-sm leading-6 text-muted-foreground">
                    Route long-running workflow events to the in-app inbox and Telegram with
                    precise per-event controls.
                  </div>
                </div>
                <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary/90">
                  <Workflow size={12} />
                  {enabledEventCount} active events
                </div>
              </div>

              <div className="mt-4 grid gap-3 md:grid-cols-3">
                <SummaryCard
                  title="In-app"
                  value={draft.channels.in_app_enabled ? 'Enabled' : 'Muted'}
                  detail="Controls inbox creation and unread badge updates."
                />
                <SummaryCard
                  title="Telegram"
                  value={draft.channels.telegram_enabled ? 'Enabled' : 'Disabled'}
                  detail={telegramSourceLabel(settings?.channels.telegram_source)}
                />
                <SummaryCard
                  title="Groups"
                  value={`${enabledGroupCount} / ${GROUP_DEFINITIONS.length}`}
                  detail="High-level switches for compile, optimizer and bots."
                />
              </div>
            </section>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="text-sm font-semibold text-foreground">Channels</div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-foreground">In-app inbox</div>
                      <div className="mt-1 text-xs leading-5 text-muted-foreground">
                        Saves notifications in Pine and updates the bell unread badge.
                      </div>
                    </div>
                    <Switch
                      checked={draft.channels.in_app_enabled}
                      onChange={(checked) =>
                        setDraft((current) => ({
                          ...current,
                          channels: { ...current.channels, in_app_enabled: checked },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-foreground">Telegram</div>
                      <div className="mt-1 text-xs leading-5 text-muted-foreground">
                        Sends alerts outside the app using your personal bot or workspace fallback.
                      </div>
                    </div>
                    <Switch
                      checked={draft.channels.telegram_enabled}
                      onChange={(checked) =>
                        setDraft((current) => ({
                          ...current,
                          channels: { ...current.channels, telegram_enabled: checked },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">Telegram routing</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    Bot token is configured in general settings. This panel only decides where
                    messages should be delivered.
                  </div>
                </div>
                <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {telegramSourceLabel(settings?.channels.telegram_source)}
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-foreground">
                    Chat ID
                  </label>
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
                    disabled={!settings?.channels.telegram_available}
                  />
                  <div className="mt-2 text-xs leading-5 text-muted-foreground">
                    Enter the user or channel chat ID that should receive notifications.
                  </div>
                </div>

                {!settings?.channels.telegram_available ? (
                  <div className="rounded-[14px] border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                    Configure a Telegram bot token in Settings → Telegram, or ask for a workspace
                    default bot on the backend.
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenSettings ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenSettings('telegram')}
                    >
                      <ExternalLink size={14} />
                      Open Telegram settings
                    </Button>
                  ) : null}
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
              </div>
            </section>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="text-sm font-semibold text-foreground">Event groups</div>
              <div className="mt-4 space-y-4">
                {GROUP_DEFINITIONS.map((group) => {
                  const Icon = group.icon
                  const groupEnabled = draft.groups[group.groupKey]
                  return (
                    <div
                      key={group.id}
                      className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <div className="mt-0.5 flex h-9 w-9 items-center justify-center rounded-[12px] border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] text-primary/90">
                            <Icon size={16} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-foreground">
                              {group.title}
                            </div>
                            <div className="mt-1 text-xs leading-5 text-muted-foreground">
                              {group.description}
                            </div>
                          </div>
                        </div>
                        <Switch
                          checked={groupEnabled}
                          onChange={(checked) =>
                            setDraft((current) => ({
                              ...current,
                              groups: { ...current.groups, [group.groupKey]: checked },
                            }))
                          }
                        />
                      </div>

                      <div className="mt-4 grid gap-3 md:grid-cols-2">
                        {group.events.map((event) => (
                          <div
                            key={event.key}
                            className={`rounded-[14px] border px-3 py-3 transition-opacity ${
                              groupEnabled
                                ? 'border-border/55 bg-[hsl(var(--surface-soft)/0.18)]'
                                : 'border-border/40 bg-[hsl(var(--surface-soft)/0.12)] opacity-60'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-sm font-medium text-foreground">
                                  {event.label}
                                </div>
                                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                                  {event.description}
                                </div>
                              </div>
                              <Switch
                                checked={draft.events[event.key]}
                                disabled={!groupEnabled}
                                onChange={(checked) =>
                                  setDraft((current) => ({
                                    ...current,
                                    events: { ...current.events, [event.key]: checked },
                                  }))
                                }
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>

            <div className="sticky bottom-0 z-10 -mx-3 mt-2 border-t border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface)/0.78),hsl(var(--surface)/0.98))] px-3 py-3 backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  {enabledEventCount} event types currently enabled across {enabledGroupCount} groups.
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleSave()}
                  disabled={isSavingSettings}
                >
                  {isSavingSettings ? 'Saving...' : 'Save delivery rules'}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
