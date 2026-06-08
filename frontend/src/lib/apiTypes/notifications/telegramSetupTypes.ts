

export interface TelegramSettingsResponse {
  bot_token?: string | null
  bot_mode: 'auto' | 'personal_bot' | 'workspace_default' | string
  effective_bot_source: 'personal_bot' | 'workspace_default' | 'not_configured' | string
  personal_bot_configured: boolean
  default_bot_available: boolean
  delivery_available: boolean
}

export interface AdminTelegramSettingsResponse {
  workspace_bot_configured: boolean
  workspace_bot_source: string
}

export interface TelegramSetupCheckRequest {
  bot_token?: string | null
  chat_id?: string | null
  send_test_message?: boolean
  send_photo_test?: boolean
}

export interface TelegramSetupStep {
  id: string
  label: string
  status: string
  code?: string | null
  message: string
  hint?: string | null
}

export interface TelegramSetupBot {
  id: number
  username?: string | null
  first_name: string
  can_join_groups?: boolean | null
  can_read_all_group_messages?: boolean | null
  supports_inline_queries?: boolean | null
}

export interface TelegramSetupResponse {
  ready: boolean
  token_source: string
  bot_token?: string | null
  chat_id?: string | null
  bot?: TelegramSetupBot | null
  chat?: {
    id: string
    kind: string
    title?: string | null
    username?: string | null
  } | null
  steps: TelegramSetupStep[]
}

export interface TelegramBotLinkResponse {
  code: string
  start_url?: string | null
  session_id?: string | null
  code_expires_at?: number | null
  linked: boolean
  chat_id?: string | null
  bot?: TelegramSetupBot | null
  chat?: {
    id: string
    kind: string
    title?: string | null
    username?: string | null
  } | null
  message: string
}
