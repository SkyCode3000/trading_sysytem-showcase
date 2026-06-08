import type { TelegramControlAiPreviewResponse } from './telegramControlAiTypes'



export interface TelegramControlSettings {
  enabled: boolean
  voice_enabled: boolean
  ai_enabled: boolean
  context_ttl_hours: number
  group_chats_read_only: boolean
  allowed_command_groups: string[]
  allowed_ai_modes: string[]
}

export interface TelegramControlCommandGroup {
  id: string
  label: string
  capabilities: string[]
}

export interface SpeechTranscriptionHealth {
  enabled: boolean
  provider: string
  model: string
  sidecar_url?: string | null
  max_duration_seconds: number
  max_bytes: number
  timeout_seconds: number
  max_concurrent: number
  temp_dir: string
  temp_dir_ready: boolean
  ffmpeg_available?: boolean | null
  ready: boolean
  message: string
}

export interface TelegramControlSettingsResponse {
  settings: TelegramControlSettings
  command_groups: TelegramControlCommandGroup[]
  speech: SpeechTranscriptionHealth
}

export type TelegramControlSettingsUpdateRequest = Partial<TelegramControlSettings>

export interface ClearTelegramControlContextRequest {
  chat_id?: string | null
}

export interface ClearTelegramControlContextResponse {
  chat_id?: string | null
  cleared: boolean
  message: string
}

export interface TelegramControlChatPreview {
  id: string | number
  type: string
  title?: string | null
  username?: string | null
}

export interface TelegramControlUserPreview {
  id: number
  username?: string | null
  first_name?: string | null
}

export interface TelegramControlVoiceUpdatePreview {
  file_id: string
  file_unique_id?: string | null
  duration?: number | null
  mime_type?: string | null
  file_size?: number | null
}

export interface TelegramControlMessagePreview {
  message_id: number
  chat: TelegramControlChatPreview
  from?: TelegramControlUserPreview | null
  text?: string | null
  voice?: TelegramControlVoiceUpdatePreview | null
}

export interface TelegramControlCallbackQueryPreview {
  id: string
  from?: TelegramControlUserPreview | null
  data?: string | null
  message?: TelegramControlMessagePreview | null
}

export interface TelegramControlUpdatePreview {
  update_id: number
  message?: TelegramControlMessagePreview | null
  callback_query?: TelegramControlCallbackQueryPreview | null
}

export interface TelegramControlInboundPreviewRequest {
  update: TelegramControlUpdatePreview
  synthetic_voice_transcript?: string | null
  synthetic_voice_language?: string | null
}

export interface TelegramControlCommandPreview {
  command: string
  status: string
  capability_id?: string | null
  params: Record<string, unknown>
  reply_text: string
  buttons: Record<string, unknown>[]
  ops?: Record<string, unknown> | null
}

export interface TelegramControlVoicePreview {
  file_id: string
  duration_seconds?: number | null
  mime_type?: string | null
  file_size?: number | null
  file_path?: string | null
  transcription?: Record<string, unknown> | null
  error?: string | null
  next_step: string
}

export interface TelegramControlInboundPreviewResponse {
  update_id: number
  chat_id?: string | null
  message_id?: number | null
  kind: 'text' | 'voice' | 'callback' | 'ignored' | string
  text?: string | null
  reply_text?: string | null
  command?: TelegramControlCommandPreview | null
  ai?: TelegramControlAiPreviewResponse | null
  voice?: TelegramControlVoicePreview | null
}

export interface TelegramControlInboundEventSummary {
  id: string
  chat_id?: string | null
  update_id: number
  message_id?: number | null
  event_kind: string
  status: string
  text_preview?: string | null
  payload_preview: Record<string, unknown>
  command_preview?: Record<string, unknown> | null
  ai_preview?: Record<string, unknown> | null
  voice_preview?: Record<string, unknown> | null
  error_message?: string | null
  created_at: string
  finished_at?: string | null
}

export interface TelegramControlInboundEventDetail extends TelegramControlInboundEventSummary {
  updated_at: string
}

export interface TelegramControlInboundEventsResponse {
  events: TelegramControlInboundEventSummary[]
}

export interface TelegramControlInboundEventResponse {
  event: TelegramControlInboundEventDetail
}
