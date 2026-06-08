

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
