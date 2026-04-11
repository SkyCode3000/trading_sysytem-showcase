import type { LucideIcon } from 'lucide-react'

export type TabId = 'inbox' | 'channels'

export type SettingsDraft = {
  channels: {
    in_app_enabled: boolean
    telegram_enabled: boolean
    telegram_chat_id: string
  }
  groups: {
    script_compile_enabled: boolean
    optimizer_enabled: boolean
    bot_status_enabled: boolean
  }
  events: {
    script_compile_queued_enabled: boolean
    script_compile_started_enabled: boolean
    script_compile_completed_enabled: boolean
    script_compile_failed_enabled: boolean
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

export type GroupKey = keyof SettingsDraft['groups']
export type EventKey = keyof SettingsDraft['events']

export type GroupDefinition = {
  id: string
  title: string
  description: string
  icon: LucideIcon
  groupKey: GroupKey
  events: Array<{
    key: EventKey
    label: string
    description: string
  }>
}
