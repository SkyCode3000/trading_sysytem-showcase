export interface MeResponse {
  id: string
  email: string
  display_name?: string | null
}

export interface ProfileResponse {
  id: string
  email: string
  display_name?: string | null
  locale?: string | null
  timezone?: string | null
  theme_id?: string | null
  settings?: Record<string, unknown>
}
