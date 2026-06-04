export interface MeResponse {
  id: string
  email?: string | null
  login_name?: string | null
  display_name?: string | null
  roles: string[]
  permissions: string[]
  is_admin: boolean
}

export interface BootstrapStatusResponse {
  super_admin_exists: boolean
  bootstrap_available: boolean
  token_configured: boolean
  owner_email_restricted: boolean
}

export interface BootstrapSuperAdminRequest {
  email: string
  password: string
  display_name?: string | null
  bootstrap_token: string
}

export interface ProfileResponse {
  id: string
  email?: string | null
  login_name?: string | null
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
  email?: string | null
  login_name?: string | null
  status: string
  display_name?: string | null
  email_verified_at?: string | null
  last_login_at?: string | null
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
  login_name: string
  email?: string | null
  password: string
  display_name?: string | null
  status?: string
  roles?: string[]
}

export interface UpdateUserRequest {
  login_name?: string
  email?: string | null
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

export interface SessionResponse {
  id: string
  user_id: string
  created_at: string
  expires_at: string
  revoked_at?: string | null
  user_agent?: string | null
  ip_hash?: string | null
  last_used_at?: string | null
  revoked_by?: string | null
  revoke_reason?: string | null
}

export interface SessionsResponse {
  sessions: SessionResponse[]
}

export interface RevokeSessionsResponse {
  revoked: number
}

export interface LoginAttemptResponse {
  id: string
  email: string
  user_id?: string | null
  success: boolean
  reason?: string | null
  ip_hash?: string | null
  user_agent?: string | null
  created_at: string
}

export interface LoginHistoryResponse {
  attempts: LoginAttemptResponse[]
}

export interface CreateInviteRequest {
  email: string
  display_name?: string | null
  roles?: string[]
  expires_in_days?: number
}

export interface InviteResponse {
  id: string
  email: string
  display_name?: string | null
  roles: string[]
  status: string
  invited_by?: string | null
  user_id?: string | null
  expires_at: string
  accepted_at?: string | null
  revoked_at?: string | null
  created_at: string
  invite_token?: string | null
  invite_url?: string | null
}

export interface InvitesResponse {
  invites: InviteResponse[]
}

export interface SecurityTokenResponse {
  token: string
  url: string
  expires_at: string
}

export interface GenericSecurityResponse {
  ok: boolean
}

export interface AcceptInviteRequest {
  token: string
  password: string
  display_name?: string | null
}

export interface PasswordResetRequest {
  email: string
}

export interface CompletePasswordResetRequest {
  token: string
  password: string
}

export interface VerifyEmailRequest {
  token: string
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
