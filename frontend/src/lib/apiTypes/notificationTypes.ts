export interface UserNotification {
  id: string
  category: string
  severity: string
  title: string
  message: string
  source_kind?: string | null
  source_id?: string | null
  payload: Record<string, unknown>
  read_at?: number | null
  created_at: number
}

export interface NotificationsResponse {
  notifications: UserNotification[]
  unread_count: number
}

export interface NotificationChannelSettings {
  in_app_enabled: boolean
  telegram_enabled: boolean
  telegram_chat_id?: string | null
  telegram_available: boolean
  telegram_source: 'personal_bot' | 'workspace_default' | 'not_configured' | string
}

export interface NotificationGroupSettings {
  strategy_compile_enabled: boolean
  optimizer_enabled: boolean
  bot_status_enabled: boolean
}

export interface NotificationEventSettings {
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

export interface NotificationSettingsResponse {
  channels: NotificationChannelSettings
  groups: NotificationGroupSettings
  events: NotificationEventSettings
}

export interface NotificationSettingsUpdateRequest {
  channels?: Partial<{
    in_app_enabled: boolean
    telegram_enabled: boolean
    telegram_chat_id: string | null
  }>
  groups?: Partial<NotificationGroupSettings>
  events?: Partial<NotificationEventSettings>
}

export interface TelegramSettingsResponse {
  bot_token?: string | null
  personal_bot_configured: boolean
  default_bot_available: boolean
  delivery_available: boolean
}
