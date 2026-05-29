export type GlobalSettingValueType =
  | 'boolean'
  | 'integer'
  | 'number'
  | 'string'
  | 'string_list'
  | 'json'
  | 'secret_string'

export interface GlobalSetting {
  key: string
  category: string
  label: string
  description: string
  value_type: GlobalSettingValueType
  env_vars: string[]
  source_file: string
  default_value: unknown
  env_value: unknown
  override_value?: unknown | null
  effective_value: unknown
  source: 'default' | 'env' | 'override' | string
  editable: boolean
  restart_required: boolean
  secret: boolean
  configured: boolean
  min?: number | null
  max?: number | null
  note?: string | null
  updated_by?: string | null
  updated_at?: string | null
}

export interface GlobalSettingsResponse {
  settings: GlobalSetting[]
}

export interface GlobalSettingUpdateRequest {
  value: unknown
  note?: string | null
}
