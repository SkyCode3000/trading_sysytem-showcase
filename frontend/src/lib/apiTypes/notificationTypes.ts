import type { AiResponseEnvelope } from './aiTypes'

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
  script_compile_enabled: boolean
  optimizer_enabled: boolean
  bot_status_enabled: boolean
}

export interface NotificationEventSettings {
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

export interface TelegramControlAiSourceRef {
  kind: string
  id: string
  label?: string | null
}

export interface TelegramControlAiPreviewRequest {
  text: string
  mode?: 'answer' | 'summarize' | 'explain' | 'route' | 'draft' | 'clarify' | 'refuse' | string
  context_scope?: 'public_safe' | 'user_private' | 'owner_private' | string
  conversation_id?: string | null
  request_id?: string | null
  source_refs?: TelegramControlAiSourceRef[]
  safe_context?: Record<string, unknown> | null
}

export interface TelegramControlAiIntentResult {
  mode: string
  confidence: number
  answer?: string | null
  proposed_capability_id?: string | null
  proposed_payload?: Record<string, unknown> | null
  requires_confirmation: boolean
  safety_flags: string[]
  source_refs: TelegramControlAiSourceRef[]
  redacted_preview: string
}

export interface TelegramControlAiPreviewResponse {
  source: string
  envelope: AiResponseEnvelope
  intent: TelegramControlAiIntentResult
  audit?: {
    surface: string
    task: string
    request_id?: string | null
    conversation_id?: string | null
    context_hash?: string | null
  }
}

export interface TelegramControlAiRunSummary {
  id: string
  surface: string
  task: string
  provider: string
  model?: string | null
  request_id?: string | null
  conversation_id?: string | null
  context_hash?: string | null
  source: string
  status: string
  intent_mode?: string | null
  proposed_capability_id?: string | null
  requires_confirmation: boolean
  safety_flags: Record<string, unknown>
  usage?: Record<string, unknown> | null
  latency_ms?: number | null
  error_code?: string | null
  error?: string | null
  redacted_preview?: string | null
  created_at: string
}

export interface TelegramControlAiRunsResponse {
  runs: TelegramControlAiRunSummary[]
}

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

export interface TelegramMessageTemplateButton {
  label: string
  url: string
}

export interface TelegramTemplateMacro {
  key: string
  label: string
  sample: string
}

export interface TelegramMessageTemplate {
  id?: string | null
  preset_key?: string | null
  name: string
  description: string
  template_kind: string
  body: string
  parse_mode: string
  buttons: TelegramMessageTemplateButton[]
  settings: Record<string, unknown>
  is_default: boolean
  is_enabled: boolean
  is_builtin: boolean
  created_at?: number | null
  updated_at?: number | null
}

export interface TelegramMessageTemplatesResponse {
  templates: TelegramMessageTemplate[]
  presets: TelegramMessageTemplate[]
  macros: TelegramTemplateMacro[]
}

export interface TelegramMessageTemplateMutationResponse {
  template: TelegramMessageTemplate
}

export interface TelegramRenderedMessagePreview {
  text: string
  parse_mode: string
  buttons: TelegramMessageTemplateButton[]
  has_photo: boolean
  character_count: number
  warnings: string[]
  telegram_limits: Record<string, unknown>
}

export interface TelegramMessageTemplatePreviewResponse {
  preview: TelegramRenderedMessagePreview
  template: TelegramMessageTemplate
  macros: TelegramTemplateMacro[]
}

export interface TelegramMessageTemplateUpsertRequest {
  name: string
  description?: string
  template_kind?: string
  body: string
  parse_mode?: string
  buttons?: TelegramMessageTemplateButton[]
  settings?: Record<string, unknown>
  is_default?: boolean
  is_enabled?: boolean
}

export interface TelegramMessageTemplateUpdateRequest {
  name?: string
  description?: string
  body?: string
  parse_mode?: string
  buttons?: TelegramMessageTemplateButton[]
  settings?: Record<string, unknown>
  is_default?: boolean
  is_enabled?: boolean
}

export interface TelegramMessageTemplatePreviewRequest {
  template_id?: string
  preset_key?: string
  name?: string
  template_kind?: string
  body?: string
  parse_mode?: string
  buttons?: TelegramMessageTemplateButton[]
  settings?: Record<string, unknown>
  sample_data?: Record<string, unknown>
}

export interface TelegramMessageTemplateTestSendRequest extends TelegramMessageTemplatePreviewRequest {
  chat_id?: string | null
  chart_snapshot_base64?: string | null
  chart_snapshot_filename?: string | null
  chart_render_payload?: Record<string, unknown> | null
}

export interface TelegramMessageTemplateTestSendResponse {
  delivered: boolean
  preview: TelegramRenderedMessagePreview
}

export interface DeliveryEventSummary {
  id: string
  evidence_url: string
  channel: string
  destination_kind: string
  destination_ref: string
  event_kind: string
  source_kind?: string | null
  source_id?: string | null
  correlation_id?: string | null
  idempotency_key?: string | null
  payload_hash: string
  payload_preview: Record<string, unknown>
  status: string
  attempt_count: number
  retryable: boolean
  max_attempts: number
  provider_status?: number | null
  provider_message_id?: string | null
  provider_response?: Record<string, unknown> | null
  error_message?: string | null
  latency_ms?: number | null
  next_attempt_at?: number | null
  last_attempt_at?: number | null
  created_at: number
  updated_at: number
  sent_at?: number | null
  failed_at?: number | null
  canceled_at?: number | null
}

export interface DeliveryEventsResponse {
  events: DeliveryEventSummary[]
}

export interface DeliveryEventsQuery {
  limit?: number
  channel?: string
  status?: string
  source_kind?: string
  source_id?: string
}
