import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type {
  InviteResponse,
  LoginAttemptResponse,
  PermissionDefinition,
  RoleDefinition,
  SecurityTokenResponse,
  SessionResponse,
  UserAccessResponse,
  UserActionAnalyticsResponse,
  UserActionEvent,
  UserActionSummaryItem,
} from '../../../lib/apiTypes'
import {
  canManageUsers,
  canManageRoles,
  canOpenAdminTab,
  canReadUsers,
  defaultAdminTab,
  emptyRoleDraft,
  emptyInviteDraft,
  emptyUserDraft,
  roleDraftFromRole,
  canReadAudit,
  type AdminTab,
  type AdminViewer,
  type AuditRiskFilter,
  type AuditScope,
  type AuditSuccessFilter,
  type InviteDraft,
  type IssuedSecurityToken,
  type RoleDraft,
  type UserDraft,
} from './types'

const upsertUser = (users: UserAccessResponse[], next: UserAccessResponse) => {
  const exists = users.some((item) => item.id === next.id)
  if (!exists) return [next, ...users]
  return users.map((item) => (item.id === next.id ? next : item))
}

const upsertRole = (roles: RoleDefinition[], next: RoleDefinition) => {
  const exists = roles.some((item) => item.name === next.name)
  const updated = exists
    ? roles.map((item) => (item.name === next.name ? next : item))
    : [...roles, next]
  return [...updated].sort((left, right) => right.rank - left.rank || left.name.localeCompare(right.name))
}

const userLabel = (user: UserAccessResponse) =>
  user.display_name || user.login_name || user.email || 'user'

const defaultAnalytics = (): UserActionAnalyticsResponse => ({
  active_users: 0,
  avg_duration_ms: null,
  categories: [],
  daily: [],
  failed: 0,
  failure_rate: 0,
  risk_levels: [],
  since: new Date().toISOString(),
  sources: [],
  succeeded: 0,
  top_actions: [],
  top_users: [],
  total_events: 0,
})

export function useAdminWorkspaceController(viewer: AdminViewer | null) {
  const auditAllowed = canReadAudit(viewer)
  const usersReadAllowed = canReadUsers(viewer)
  const usersManageAllowed = canManageUsers(viewer)
  const rolesManageAllowed = canManageRoles(viewer)
  const rolesReadAllowed = usersReadAllowed || rolesManageAllowed
  const invitesReadAllowed = usersReadAllowed || usersManageAllowed
  const [activeTab, setActiveTab] = useState<AdminTab>(() => defaultAdminTab(viewer))
  const [users, setUsers] = useState<UserAccessResponse[]>([])
  const [roles, setRoles] = useState<RoleDefinition[]>([])
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([])
  const [events, setEvents] = useState<UserActionEvent[]>([])
  const [summary, setSummary] = useState<UserActionSummaryItem[]>([])
  const [analytics, setAnalytics] = useState<UserActionAnalyticsResponse>(() => defaultAnalytics())
  const [sessions, setSessions] = useState<SessionResponse[]>([])
  const [loginAttempts, setLoginAttempts] = useState<LoginAttemptResponse[]>([])
  const [invites, setInvites] = useState<InviteResponse[]>([])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [selectedRoleName, setSelectedRoleName] = useState<string | null>(null)
  const [auditScope, setAuditScope] = useState<AuditScope>('selected')
  const [auditDays, setAuditDays] = useState(14)
  const [auditCategory, setAuditCategory] = useState('')
  const [auditAction, setAuditAction] = useState('')
  const [auditRisk, setAuditRisk] = useState<AuditRiskFilter>('')
  const [auditSuccess, setAuditSuccess] = useState<AuditSuccessFilter>('')
  const [userQuery, setUserQuery] = useState('')
  const [roleQuery, setRoleQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [auditLoading, setAuditLoading] = useState(false)
  const [userSecurityLoading, setUserSecurityLoading] = useState(false)
  const [invitesLoading, setInvitesLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [issuedToken, setIssuedToken] = useState<IssuedSecurityToken | null>(null)
  const [userModalMode, setUserModalMode] = useState<'create' | 'edit' | null>(null)
  const [roleModalMode, setRoleModalMode] = useState<'create' | 'edit' | null>(null)
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [userDraft, setUserDraft] = useState<UserDraft>(() => emptyUserDraft())
  const [roleDraft, setRoleDraft] = useState<RoleDraft>(() => emptyRoleDraft())
  const [inviteDraft, setInviteDraft] = useState<InviteDraft>(() => emptyInviteDraft())

  const selectedUser = useMemo(
    () => users.find((item) => item.id === selectedUserId) ?? users[0] ?? null,
    [selectedUserId, users],
  )
  const selectedRole = useMemo(
    () => roles.find((item) => item.name === selectedRoleName) ?? roles[0] ?? null,
    [roles, selectedRoleName],
  )
  const selectedAuditUserId = auditScope === 'selected' ? selectedUser?.id : undefined
  const roleMap = useMemo(() => new Map(roles.map((role) => [role.name, role])), [roles])

  const filteredUsers = useMemo(() => {
    const normalized = userQuery.trim().toLowerCase()
    if (!normalized) return users
    return users.filter((item) =>
      [item.login_name ?? '', item.email ?? '', item.display_name ?? '', item.status, item.roles.join(' ')]
        .join(' ')
        .toLowerCase()
        .includes(normalized),
    )
  }, [userQuery, users])

  const filteredRoles = useMemo(() => {
    const normalized = roleQuery.trim().toLowerCase()
    if (!normalized) return roles
    return roles.filter((item) =>
      [item.name, item.display_name, item.description, item.permissions.join(' ')]
        .join(' ')
        .toLowerCase()
        .includes(normalized),
    )
  }, [roleQuery, roles])

  const stats = useMemo(() => {
    const admins = users.filter((item) => item.is_admin).length
    const active = users.filter((item) => item.status === 'active').length
    const disabled = users.filter((item) => item.status !== 'active').length
    const customRoles = roles.filter((item) => !item.system_role).length
    return {
      active,
      admins,
      customRoles,
      disabled,
      failedEvents: analytics.failed,
      roles: roles.length,
      total: users.length,
    }
  }, [analytics.failed, roles, users])

  const loadUsersAndRoles = useCallback(async () => {
    setError(null)
    const [usersResponse, rolesResponse, permissionsResponse] = await Promise.all([
      usersReadAllowed ? api.listUsers({ limit: 200 }) : Promise.resolve({ users: [] }),
      rolesReadAllowed ? api.listRoles() : Promise.resolve({ roles: [] }),
      rolesReadAllowed ? api.listPermissions() : Promise.resolve({ permissions: [] }),
    ])
    setUsers(usersResponse.users)
    setRoles(rolesResponse.roles)
    setPermissions(permissionsResponse.permissions)
    setSelectedUserId((current) => current ?? usersResponse.users[0]?.id ?? null)
    setSelectedRoleName((current) => current ?? rolesResponse.roles[0]?.name ?? null)
  }, [rolesReadAllowed, usersReadAllowed])

  const loadAudit = useCallback(async () => {
    if (!auditAllowed) {
      setEvents([])
      setSummary([])
      setAnalytics(defaultAnalytics())
      return
    }
    setAuditLoading(true)
    setError(null)
    try {
      const filters = {
        action: auditAction.trim() || undefined,
        category: auditCategory.trim() || undefined,
        days: auditDays,
        risk_level: auditRisk || undefined,
        success:
          auditSuccess === 'success' ? true : auditSuccess === 'failure' ? false : undefined,
      }
      const params = selectedAuditUserId ? { user_id: selectedAuditUserId } : undefined
      const [eventsResponse, summaryResponse, analyticsResponse] = await Promise.all([
        api.listUserActionEvents({ limit: 150, ...filters, ...(params ?? {}) }),
        api.userActionSummary({ days: auditDays, ...(params ?? {}) }),
        api.userActionAnalytics({ days: auditDays, ...(params ?? {}) }),
      ])
      setEvents(eventsResponse.events)
      setSummary(summaryResponse.actions)
      setAnalytics(analyticsResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit events')
    } finally {
      setAuditLoading(false)
    }
  }, [auditAction, auditAllowed, auditCategory, auditDays, auditRisk, auditSuccess, selectedAuditUserId])

  const loadUserSecurity = useCallback(async () => {
    if (!selectedUser) {
      setSessions([])
      setLoginAttempts([])
      return
    }
    if (!usersManageAllowed && !auditAllowed) {
      setSessions([])
      setLoginAttempts([])
      return
    }
    setUserSecurityLoading(true)
    try {
      const [sessionsResponse, historyResponse] = await Promise.all([
        usersManageAllowed
          ? api.listAdminUserSessions(selectedUser.id)
          : Promise.resolve({ sessions: [] }),
        auditAllowed
          ? api.listAdminUserLoginHistory(selectedUser.id)
          : Promise.resolve({ attempts: [] }),
      ])
      setSessions(sessionsResponse.sessions)
      setLoginAttempts(historyResponse.attempts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user security data')
    } finally {
      setUserSecurityLoading(false)
    }
  }, [auditAllowed, selectedUser, usersManageAllowed])

  const loadInvites = useCallback(async () => {
    if (!invitesReadAllowed) {
      setInvites([])
      return
    }
    setInvitesLoading(true)
    try {
      const response = await api.listInvites({ include_closed: true, limit: 100 })
      setInvites(response.invites)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load invites')
    } finally {
      setInvitesLoading(false)
    }
  }, [invitesReadAllowed])

  const reloadAll = useCallback(async () => {
    setLoading(true)
    try {
      await loadUsersAndRoles()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data')
    } finally {
      setLoading(false)
    }
  }, [loadUsersAndRoles])

  useEffect(() => {
    if (!viewer) return
    void reloadAll()
  }, [reloadAll, viewer])

  useEffect(() => {
    if (!viewer) return
    setActiveTab((current) => {
      if (!canOpenAdminTab(viewer, current)) return defaultAdminTab(viewer)
      return current
    })
  }, [viewer])

  useEffect(() => {
    if (!viewer) return
    void loadAudit()
  }, [loadAudit, viewer])

  useEffect(() => {
    if (!viewer) return
    void loadUserSecurity()
  }, [loadUserSecurity, viewer])

  useEffect(() => {
    if (!viewer) return
    void loadInvites()
  }, [loadInvites, viewer])

  const openCreateUser = () => {
    setFeedback(null)
    setUserDraft(emptyUserDraft())
    setUserModalMode('create')
  }

  const openEditUser = (item: UserAccessResponse) => {
    setFeedback(null)
    setUserDraft({
      loginName: item.login_name ?? '',
      email: item.email ?? '',
      password: '',
      displayName: item.display_name ?? '',
      status: item.status,
      roles: item.roles.length > 0 ? item.roles : ['viewer'],
    })
    setUserModalMode('edit')
  }

  const closeUserModal = () => {
    if (!saving) setUserModalMode(null)
  }

  const toggleUserRole = (roleName: string) => {
    setUserDraft((current) => {
      const exists = current.roles.includes(roleName)
      const roles = exists
        ? current.roles.filter((item) => item !== roleName)
        : [...current.roles, roleName]
      return { ...current, roles: roles.length > 0 ? roles : current.roles }
    })
  }

  const saveUserDraft = async () => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const saved =
        userModalMode === 'create'
          ? await api.createUser({
              display_name: userDraft.displayName || null,
              email: userDraft.email.trim() || null,
              login_name: userDraft.loginName,
              password: userDraft.password,
              roles: userDraft.roles,
              status: userDraft.status,
            })
          : selectedUser
            ? await api.updateUser(selectedUser.id, {
                display_name: userDraft.displayName || null,
                email: userDraft.email.trim() || null,
                login_name: userDraft.loginName,
                ...(userDraft.password.trim() ? { password: userDraft.password } : {}),
                roles: userDraft.roles,
                status: userDraft.status,
              })
            : null

      if (saved) {
        setUsers((current) => upsertUser(current, saved))
        setSelectedUserId(saved.id)
        setFeedback(userModalMode === 'create' ? 'User created' : 'User updated')
      }
      setUserModalMode(null)
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user')
    } finally {
      setSaving(false)
    }
  }

  const disableSelectedUser = async () => {
    if (!selectedUser) return
    if (selectedUser.id === viewer?.id) {
      setError('You cannot disable your own account.')
      return
    }
    const ok = window.confirm(`Disable ${userLabel(selectedUser)}? The user will lose access immediately.`)
    if (!ok) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const updated = await api.deleteUser(selectedUser.id)
      setUsers((current) => upsertUser(current, updated))
      setFeedback('User disabled')
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disable user')
    } finally {
      setSaving(false)
    }
  }

  const openCreateRole = () => {
    setFeedback(null)
    setRoleDraft(emptyRoleDraft())
    setRoleModalMode('create')
  }

  const openCreateInvite = () => {
    setFeedback(null)
    setIssuedToken(null)
    setInviteDraft(emptyInviteDraft())
    setInviteModalOpen(true)
  }

  const closeInviteModal = () => {
    if (!saving) setInviteModalOpen(false)
  }

  const toggleInviteRole = (roleName: string) => {
    setInviteDraft((current) => {
      const exists = current.roles.includes(roleName)
      const roles = exists
        ? current.roles.filter((item) => item !== roleName)
        : [...current.roles, roleName]
      return { ...current, roles: roles.length > 0 ? roles : current.roles }
    })
  }

  const openEditRole = (role: RoleDefinition) => {
    setFeedback(null)
    setRoleDraft(roleDraftFromRole(role))
    setRoleModalMode('edit')
  }

  const openCloneRole = (role: RoleDefinition) => {
    setFeedback(null)
    setRoleDraft({
      ...roleDraftFromRole(role),
      displayName: `${role.display_name} copy`,
      name: `${role.name}_copy`,
      rank: String(Math.min(role.rank, 850)),
    })
    setRoleModalMode('create')
  }

  const closeRoleModal = () => {
    if (!saving) setRoleModalMode(null)
  }

  const toggleRolePermission = (permissionId: string) => {
    setRoleDraft((current) => {
      const exists = current.permissions.includes(permissionId)
      const permissions = exists
        ? current.permissions.filter((item) => item !== permissionId)
        : [...current.permissions, permissionId]
      return { ...current, permissions: permissions.length > 0 ? permissions : current.permissions }
    })
  }

  const saveRoleDraft = async () => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const rank = Number.parseInt(roleDraft.rank, 10)
      if (Number.isNaN(rank)) throw new Error('Role rank must be a number')
      const saved =
        roleModalMode === 'create'
          ? await api.createRole({
              description: roleDraft.description,
              display_name: roleDraft.displayName,
              name: roleDraft.name,
              permissions: roleDraft.permissions,
              rank,
            })
          : selectedRole
            ? await api.updateRole(selectedRole.name, {
                description: roleDraft.description,
                display_name: roleDraft.displayName,
                permissions: roleDraft.permissions,
                rank,
              })
            : null

      if (saved) {
        setRoles((current) => upsertRole(current, saved))
        setSelectedRoleName(saved.name)
        await loadUsersAndRoles()
        setFeedback(roleModalMode === 'create' ? 'Role created' : 'Role updated')
      }
      setRoleModalMode(null)
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save role')
    } finally {
      setSaving(false)
    }
  }

  const deleteSelectedRole = async () => {
    if (!selectedRole) return
    const ok = window.confirm(`Delete custom role ${selectedRole.display_name}?`)
    if (!ok) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      await api.deleteRole(selectedRole.name)
      setRoles((current) => current.filter((item) => item.name !== selectedRole.name))
      setSelectedRoleName((current) => (current === selectedRole.name ? null : current))
      setFeedback('Role deleted')
      await loadUsersAndRoles()
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete role')
    } finally {
      setSaving(false)
    }
  }

  const saveInviteDraft = async () => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    setIssuedToken(null)
    try {
      const expiresInDays = Number.parseInt(inviteDraft.expiresInDays, 10)
      if (Number.isNaN(expiresInDays) || expiresInDays < 1 || expiresInDays > 90) {
        throw new Error('Invite expiry must be 1-90 days')
      }
      const invite = await api.createInvite({
        display_name: inviteDraft.displayName.trim() || null,
        email: inviteDraft.email.trim(),
        expires_in_days: expiresInDays,
        roles: inviteDraft.roles,
      })
      setInvites((current) => [invite, ...current.filter((item) => item.id !== invite.id)])
      if (invite.invite_token && invite.invite_url) {
        setIssuedToken({
          expiresAt: invite.expires_at,
          kind: 'invite',
          token: invite.invite_token,
          url: invite.invite_url,
        })
      }
      setInviteModalOpen(false)
      setFeedback('Invite created')
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invite')
    } finally {
      setSaving(false)
    }
  }

  const revokeInvite = async (invite: InviteResponse) => {
    const ok = window.confirm(`Revoke invite for ${invite.email}?`)
    if (!ok) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      await api.revokeInvite(invite.id)
      await loadInvites()
      await loadAudit()
      setFeedback('Invite revoked')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke invite')
    } finally {
      setSaving(false)
    }
  }

  const tokenInfo = (
    kind: IssuedSecurityToken['kind'],
    response: SecurityTokenResponse,
  ): IssuedSecurityToken => ({
    expiresAt: response.expires_at,
    kind,
    token: response.token,
    url: response.url,
  })

  const issuePasswordReset = async () => {
    if (!selectedUser) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const response = await api.createPasswordResetToken(selectedUser.id)
      setIssuedToken(tokenInfo('password_reset', response))
      setFeedback('Password reset token issued')
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue reset token')
    } finally {
      setSaving(false)
    }
  }

  const issueEmailVerification = async () => {
    if (!selectedUser) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const response = await api.createEmailVerificationToken(selectedUser.id)
      setIssuedToken(tokenInfo('email_verification', response))
      setFeedback('Email verification token issued')
      await loadAudit()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue verification token')
    } finally {
      setSaving(false)
    }
  }

  const revokeUserSession = async (sessionId: string) => {
    if (!selectedUser) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      await api.revokeAdminUserSession(selectedUser.id, sessionId)
      await loadUserSecurity()
      await loadAudit()
      setFeedback('Session revoked')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke session')
    } finally {
      setSaving(false)
    }
  }

  const revokeUserSessions = async () => {
    if (!selectedUser) return
    const ok = window.confirm(`Log out all active sessions for ${userLabel(selectedUser)}?`)
    if (!ok) return
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const response = await api.logoutAdminUserSessions(selectedUser.id)
      await loadUserSecurity()
      await loadAudit()
      setFeedback(`Revoked ${response.revoked} sessions`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke sessions')
    } finally {
      setSaving(false)
    }
  }

  const downloadAuditCsv = () => {
    const escapeCsv = (value: unknown) => {
      const text = value == null ? '' : String(value)
      return `"${text.replace(/"/g, '""')}"`
    }
    const rows = [
      [
        'created_at',
        'user_id',
        'category',
        'action',
        'risk_level',
        'success',
        'method',
        'path',
        'status_code',
        'target_kind',
        'target_id',
        'duration_ms',
      ],
      ...events.map((event) => [
        event.created_at,
        event.user_id ?? '',
        event.category,
        event.action,
        event.risk_level,
        event.success ? 'success' : 'failure',
        event.method ?? '',
        event.path ?? '',
        event.status_code ?? '',
        event.target_kind ?? '',
        event.target_id ?? '',
        event.duration_ms ?? '',
      ]),
    ]
    const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `audit-events-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return {
    activeTab,
    auditAction,
    auditCategory,
    analytics,
    auditDays,
    auditLoading,
    auditRisk,
    auditScope,
    auditSuccess,
    closeInviteModal,
    disableSelectedUser,
    downloadAuditCsv,
    error,
    events,
    feedback,
    filteredRoles,
    filteredUsers,
    inviteDraft,
    inviteModalOpen,
    invites,
    invitesLoading,
    issueEmailVerification,
    issuePasswordReset,
    issuedToken,
    loadInvites,
    loading,
    loginAttempts,
    loadAudit,
    openCloneRole,
    openCreateRole,
    openCreateInvite,
    openCreateUser,
    openEditRole,
    openEditUser,
    permissions,
    reloadAll,
    roleDraft,
    roleMap,
    roleModalMode,
    roleQuery,
    roles,
    saveRoleDraft,
    saveInviteDraft,
    saveUserDraft,
    saving,
    selectedRole,
    selectedUser,
    sessions,
    setActiveTab,
    setAuditAction,
    setAuditCategory,
    setAuditDays,
    setAuditRisk,
    setAuditScope,
    setAuditSuccess,
    setError,
    setFeedback,
    setInviteDraft,
    setRoleDraft,
    setRoleQuery,
    setSelectedRoleName,
    setSelectedUserId,
    setUserDraft,
    setUserQuery,
    stats,
    summary,
    toggleInviteRole,
    toggleRolePermission,
    toggleUserRole,
    userDraft,
    userModalMode,
    userQuery,
    userSecurityLoading,
    users,
    closeRoleModal,
    closeUserModal,
    deleteSelectedRole,
    revokeInvite,
    revokeUserSession,
    revokeUserSessions,
  }
}
