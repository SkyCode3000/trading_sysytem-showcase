export interface MeResponse {
  id: string
  email: string
  display_name?: string | null
  roles: string[]
  permissions: string[]
  is_admin: boolean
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

export interface PermissionDefinition {
  id: string
  category: string
  risk_level: 'read_only' | 'low' | 'medium' | 'high'
  description: string
}

export interface RoleDefinition {
  name: string
  display_name: string
  description: string
  rank: number
  permissions: string[]
}

export interface UserAccessResponse {
  id: string
  email: string
  status: string
  display_name?: string | null
  created_at: string
  updated_at: string
  roles: string[]
  permissions: string[]
  is_admin: boolean
}

export interface UsersListResponse {
  users: UserAccessResponse[]
}

export interface CreateUserRequest {
  email: string
  password: string
  display_name?: string | null
  status?: string
  roles?: string[]
}

export interface UpdateUserRequest {
  email?: string
  password?: string
  display_name?: string | null
  status?: string
  roles?: string[]
}

export interface RolesResponse {
  roles: RoleDefinition[]
}

export interface PermissionsResponse {
  permissions: PermissionDefinition[]
}

export interface UserActionEvent {
  id: string
  user_id?: string | null
  action: string
  category: string
  risk_level: 'read_only' | 'low' | 'medium' | 'high'
  method?: string | null
  path?: string | null
  status_code?: number | null
  success: boolean
  source: string
  target_kind?: string | null
  target_id?: string | null
  request_id?: string | null
  ip_hash?: string | null
  user_agent?: string | null
  duration_ms?: number | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface UserActionEventsResponse {
  events: UserActionEvent[]
}

export interface UserActionSummaryItem {
  action: string
  category: string
  risk_level: 'read_only' | 'low' | 'medium' | 'high'
  total: number
  succeeded: number
  failed: number
  latest_at: string
}

export interface UserActionSummaryResponse {
  since: string
  actions: UserActionSummaryItem[]
}
