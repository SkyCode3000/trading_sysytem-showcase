import { client, type AuthResponse } from '../apiClient'
import type {
  AcceptInviteRequest,
  BootstrapStatusResponse,
  BootstrapSuperAdminRequest,
  CompletePasswordResetRequest,
  CreateInviteRequest,
  CreateUserRequest,
  CreateRoleRequest,
  GenericSecurityResponse,
  InviteResponse,
  InvitesResponse,
  LoginHistoryResponse,
  MeResponse,
  PasswordResetRequest,
  PermissionsResponse,
  RoleDefinition,
  ProfileResponse,
  RevokeSessionsResponse,
  RolesResponse,
  SecurityTokenResponse,
  SessionsResponse,
  UserAccessResponse,
  UserActionAnalyticsResponse,
  UserActionEventsResponse,
  UserActionSummaryResponse,
  UpdateRoleRequest,
  UpdateUserRequest,
  VerifyEmailRequest,
  UsersListResponse,
} from '../apiTypes'

export const accountApi = {
  async register(email: string, password: string, displayName?: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/register', {
      email,
      password,
      display_name: displayName,
    })
    return res.data
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/login', { email, password })
    return res.data
  },

  async bootstrapStatus(): Promise<BootstrapStatusResponse> {
    const res = await client.get<BootstrapStatusResponse>('/v1/auth/bootstrap/status')
    return res.data
  },

  async bootstrapSuperAdmin(payload: BootstrapSuperAdminRequest): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/bootstrap/super-admin', payload)
    return res.data
  },

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/refresh', { refresh_token: refreshToken })
    return res.data
  },

  async me(): Promise<MeResponse> {
    const res = await client.get<MeResponse>('/v1/auth/me')
    return res.data
  },

  async listOwnSessions(): Promise<SessionsResponse> {
    const res = await client.get<SessionsResponse>('/v1/auth/sessions')
    return res.data
  },

  async revokeOwnSession(sessionId: string): Promise<void> {
    await client.delete(`/v1/auth/sessions/${sessionId}`)
  },

  async logoutAllSessions(): Promise<RevokeSessionsResponse> {
    const res = await client.post<RevokeSessionsResponse>('/v1/auth/logout-all')
    return res.data
  },

  async listOwnLoginHistory(): Promise<LoginHistoryResponse> {
    const res = await client.get<LoginHistoryResponse>('/v1/auth/login-history')
    return res.data
  },

  async acceptInvite(payload: AcceptInviteRequest): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/invites/accept', payload)
    return res.data
  },

  async requestPasswordReset(payload: PasswordResetRequest): Promise<GenericSecurityResponse> {
    const res = await client.post<GenericSecurityResponse>('/v1/auth/password-reset/request', payload)
    return res.data
  },

  async completePasswordReset(
    payload: CompletePasswordResetRequest,
  ): Promise<GenericSecurityResponse> {
    const res = await client.post<GenericSecurityResponse>('/v1/auth/password-reset/complete', payload)
    return res.data
  },

  async verifyEmail(payload: VerifyEmailRequest): Promise<GenericSecurityResponse> {
    const res = await client.post<GenericSecurityResponse>('/v1/auth/email-verification/verify', payload)
    return res.data
  },

  async getProfile(): Promise<ProfileResponse> {
    const res = await client.get<ProfileResponse>('/v1/profile')
    return res.data
  },

  async updateProfile(payload: {
    display_name?: string | null
    locale?: string | null
    timezone?: string | null
    theme_id?: string | null
    settings?: Record<string, unknown>
  }): Promise<ProfileResponse> {
    const res = await client.patch<ProfileResponse>('/v1/profile', payload)
    return res.data
  },

  async listUsers(params?: { limit?: number; offset?: number }): Promise<UsersListResponse> {
    const res = await client.get<UsersListResponse>('/v1/admin/users', { params })
    return res.data
  },

  async createUser(payload: CreateUserRequest): Promise<UserAccessResponse> {
    const res = await client.post<UserAccessResponse>('/v1/admin/users', payload)
    return res.data
  },

  async getUserAccess(userId: string): Promise<UserAccessResponse> {
    const res = await client.get<UserAccessResponse>(`/v1/admin/users/${userId}`)
    return res.data
  },

  async updateUser(userId: string, payload: UpdateUserRequest): Promise<UserAccessResponse> {
    const res = await client.patch<UserAccessResponse>(`/v1/admin/users/${userId}`, payload)
    return res.data
  },

  async deleteUser(userId: string): Promise<UserAccessResponse> {
    const res = await client.delete<UserAccessResponse>(`/v1/admin/users/${userId}`)
    return res.data
  },

  async updateUserRoles(userId: string, roles: string[]): Promise<UserAccessResponse> {
    const res = await client.put<UserAccessResponse>(`/v1/admin/users/${userId}/roles`, { roles })
    return res.data
  },

  async updateUserStatus(userId: string, status: string): Promise<UserAccessResponse> {
    const res = await client.patch<UserAccessResponse>(`/v1/admin/users/${userId}/status`, {
      status,
    })
    return res.data
  },

  async listAdminUserSessions(userId: string): Promise<SessionsResponse> {
    const res = await client.get<SessionsResponse>(`/v1/admin/users/${userId}/sessions`)
    return res.data
  },

  async revokeAdminUserSession(userId: string, sessionId: string): Promise<void> {
    await client.delete(`/v1/admin/users/${userId}/sessions/${sessionId}`)
  },

  async logoutAdminUserSessions(userId: string): Promise<RevokeSessionsResponse> {
    const res = await client.delete<RevokeSessionsResponse>(`/v1/admin/users/${userId}/sessions`)
    return res.data
  },

  async listAdminUserLoginHistory(userId: string): Promise<LoginHistoryResponse> {
    const res = await client.get<LoginHistoryResponse>(`/v1/admin/users/${userId}/login-history`)
    return res.data
  },

  async createPasswordResetToken(userId: string): Promise<SecurityTokenResponse> {
    const res = await client.post<SecurityTokenResponse>(`/v1/admin/users/${userId}/password-reset`)
    return res.data
  },

  async createEmailVerificationToken(userId: string): Promise<SecurityTokenResponse> {
    const res = await client.post<SecurityTokenResponse>(`/v1/admin/users/${userId}/email-verification`)
    return res.data
  },

  async listInvites(params?: {
    include_closed?: boolean
    limit?: number
  }): Promise<InvitesResponse> {
    const res = await client.get<InvitesResponse>('/v1/admin/invites', { params })
    return res.data
  },

  async createInvite(payload: CreateInviteRequest): Promise<InviteResponse> {
    const res = await client.post<InviteResponse>('/v1/admin/invites', payload)
    return res.data
  },

  async revokeInvite(inviteId: string): Promise<void> {
    await client.delete(`/v1/admin/invites/${inviteId}`)
  },

  async listRoles(): Promise<RolesResponse> {
    const res = await client.get<RolesResponse>('/v1/admin/roles')
    return res.data
  },

  async createRole(payload: CreateRoleRequest): Promise<RoleDefinition> {
    const res = await client.post<RoleDefinition>('/v1/admin/roles', payload)
    return res.data
  },

  async updateRole(roleName: string, payload: UpdateRoleRequest): Promise<RoleDefinition> {
    const res = await client.patch<RoleDefinition>(
      `/v1/admin/roles/${encodeURIComponent(roleName)}`,
      payload,
    )
    return res.data
  },

  async deleteRole(roleName: string): Promise<void> {
    await client.delete(`/v1/admin/roles/${encodeURIComponent(roleName)}`)
  },

  async listPermissions(): Promise<PermissionsResponse> {
    const res = await client.get<PermissionsResponse>('/v1/admin/permissions')
    return res.data
  },

  async listUserActionEvents(params?: {
    limit?: number
    offset?: number
    user_id?: string
    category?: string
    action?: string
    risk_level?: string
    success?: boolean
    days?: number
  }): Promise<UserActionEventsResponse> {
    const res = await client.get<UserActionEventsResponse>('/v1/admin/audit/events', { params })
    return res.data
  },

  async userActionSummary(params?: {
    days?: number
    user_id?: string
  }): Promise<UserActionSummaryResponse> {
    const res = await client.get<UserActionSummaryResponse>('/v1/admin/audit/summary', { params })
    return res.data
  },

  async userActionAnalytics(params?: {
    days?: number
    user_id?: string
  }): Promise<UserActionAnalyticsResponse> {
    const res = await client.get<UserActionAnalyticsResponse>('/v1/admin/audit/analytics', {
      params,
    })
    return res.data
  },
}
