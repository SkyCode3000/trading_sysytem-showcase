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
  id: string
  name: string
  display_name: string
  description: string
  system_role: boolean
  rank: number
  permissions: string[]
  active_users: number
  created_at: string
  updated_at: string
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

export interface CreateRoleRequest {
  name: string
  display_name: string
  description: string
  rank?: number
  permissions: string[]
}

export interface UpdateRoleRequest {
  display_name?: string
  description?: string
  rank?: number
  permissions?: string[]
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

export interface UserActionDailyItem {
  day: string
  total: number
  succeeded: number
  failed: number
}

export interface UserActionBreakdownItem {
  key: string
  total: number
  failed: number
}

export interface UserActionUserItem {
  user_id?: string | null
  email?: string | null
  display_name?: string | null
  total: number
  failed: number
  latest_at: string
}

export interface UserActionAnalyticsResponse {
  since: string
  total_events: number
  succeeded: number
  failed: number
  failure_rate: number
  active_users: number
  avg_duration_ms?: number | null
  daily: UserActionDailyItem[]
  categories: UserActionBreakdownItem[]
  risk_levels: UserActionBreakdownItem[]
  sources: UserActionBreakdownItem[]
  top_users: UserActionUserItem[]
  top_actions: UserActionSummaryItem[]
}
