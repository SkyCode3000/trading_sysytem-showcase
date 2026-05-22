import { Bell, Bot, Code2, Gauge, Settings2 } from 'lucide-react'
import type { NotificationSettingsResponse } from '../../lib/api'
import type { TranslationKey } from '../../i18n'
import type { GroupDefinition, SettingsDraft, TabId } from './notificationTypes'

type TFunction = (key: TranslationKey, values?: Record<string, string | number>) => string

export const TABS: { id: TabId; label: string; icon: typeof Bell }[] = [
  { id: 'inbox', label: 'Inbox', icon: Bell },
  { id: 'channels', label: 'Delivery', icon: Settings2 },
]

export const GROUP_DEFINITIONS: GroupDefinition[] = [
  {
    id: 'script_compile',
    title: 'Script compile',
    description: 'Saved script compilation and artifact readiness',
    icon: Code2,
    groupKey: 'script_compile_enabled',
    events: [
      {
        key: 'script_compile_queued_enabled',
        label: 'Queued',
        description: 'When a saved script is placed into the compile queue',
      },
      {
        key: 'script_compile_started_enabled',
        label: 'Started',
        description: 'When background compilation actually begins',
      },
      {
        key: 'script_compile_completed_enabled',
        label: 'Completed',
        description: 'When IR and GPU artifacts finish successfully',
      },
      {
        key: 'script_compile_failed_enabled',
        label: 'Failed',
        description: 'When compile or artifact export ends with an error',
      },
    ],
  },
  {
    id: 'optimizer',
    title: 'Scan',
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

export const defaultDraft = (settings: NotificationSettingsResponse | null): SettingsDraft => ({
  channels: {
    in_app_enabled: settings?.channels?.in_app_enabled ?? true,
    telegram_enabled: settings?.channels?.telegram_enabled ?? false,
    telegram_chat_id: settings?.channels?.telegram_chat_id ?? '',
  },
  groups: {
    script_compile_enabled: settings?.groups?.script_compile_enabled ?? true,
    optimizer_enabled: settings?.groups?.optimizer_enabled ?? true,
    bot_status_enabled: settings?.groups?.bot_status_enabled ?? true,
  },
  events: {
    script_compile_queued_enabled: settings?.events?.script_compile_queued_enabled ?? false,
    script_compile_started_enabled: settings?.events?.script_compile_started_enabled ?? false,
    script_compile_completed_enabled:
      settings?.events?.script_compile_completed_enabled ?? true,
    script_compile_failed_enabled: settings?.events?.script_compile_failed_enabled ?? true,
    optimizer_queued_enabled: settings?.events?.optimizer_queued_enabled ?? true,
    optimizer_started_enabled: settings?.events?.optimizer_started_enabled ?? true,
    optimizer_canceling_enabled: settings?.events?.optimizer_canceling_enabled ?? true,
    optimizer_completed_enabled: settings?.events?.optimizer_completed_enabled ?? true,
    optimizer_failed_enabled: settings?.events?.optimizer_failed_enabled ?? true,
    optimizer_canceled_enabled: settings?.events?.optimizer_canceled_enabled ?? true,
    bot_running_enabled: settings?.events?.bot_running_enabled ?? true,
    bot_stopped_enabled: settings?.events?.bot_stopped_enabled ?? true,
    bot_error_enabled: settings?.events?.bot_error_enabled ?? true,
  },
})

export const telegramSourceLabel = (t: TFunction, source: string | undefined) => {
  if (source === 'personal_bot') return t('notifications.source.personalBot')
  if (source === 'workspace_default') return t('notifications.source.workspaceDefault')
  return t('notifications.source.notConfigured')
}
