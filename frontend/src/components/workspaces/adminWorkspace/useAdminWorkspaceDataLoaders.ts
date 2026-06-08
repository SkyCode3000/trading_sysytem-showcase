import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { api } from '../../../lib/api'
import type {
  InviteResponse,
  LoginAttemptResponse,
  PermissionDefinition,
  RoleDefinition,
  SessionResponse,
  UserAccessResponse,
  UserActionEvent,
  UserActionSummaryItem,
} from '../../../lib/apiTypes'
import type { AdminViewer, AuditRiskFilter, AuditSuccessFilter } from './types'
import { defaultAnalytics } from './adminWorkspaceControllerModel'

type SetError = Dispatch<SetStateAction<string | null>>

type DirectoryLoaderArgs = {
  rolesReadAllowed: boolean
  setError: SetError
  usersReadAllowed: boolean
  viewer: AdminViewer | null
}

export function useAdminDirectoryData({
  rolesReadAllowed,
  setError,
  usersReadAllowed,
  viewer,
}: DirectoryLoaderArgs) {
  const [users, setUsers] = useState<UserAccessResponse[]>([])
  const [roles, setRoles] = useState<RoleDefinition[]>([])
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([])
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [selectedRoleName, setSelectedRoleName] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const selectedUser = useMemo(
    () => users.find((item) => item.id === selectedUserId) ?? users[0] ?? null,
    [selectedUserId, users],
  )
  const selectedRole = useMemo(
    () => roles.find((item) => item.name === selectedRoleName) ?? roles[0] ?? null,
    [roles, selectedRoleName],
  )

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
  }, [rolesReadAllowed, setError, usersReadAllowed])

  const reloadAll = useCallback(async () => {
    setLoading(true)
    try {
      await loadUsersAndRoles()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data')
    } finally {
      setLoading(false)
    }
  }, [loadUsersAndRoles, setError])

  useEffect(() => {
    if (!viewer) return
    void reloadAll()
  }, [reloadAll, viewer])

  return {
    loadUsersAndRoles,
    loading,
    permissions,
    reloadAll,
    roles,
    selectedRole,
    selectedRoleName,
    selectedUser,
    selectedUserId,
    setRoles,
    setSelectedRoleName,
    setSelectedUserId,
    setUsers,
    users,
  }
}

type AuditLoaderArgs = {
  action: string
  allowed: boolean
  category: string
  days: number
  risk: AuditRiskFilter
  selectedUserId?: string
  setError: SetError
  success: AuditSuccessFilter
  viewer: AdminViewer | null
}

export function useAdminAuditData({
  action,
  allowed,
  category,
  days,
  risk,
  selectedUserId,
  setError,
  success,
  viewer,
}: AuditLoaderArgs) {
  const [events, setEvents] = useState<UserActionEvent[]>([])
  const [summary, setSummary] = useState<UserActionSummaryItem[]>([])
  const [analytics, setAnalytics] = useState(() => defaultAnalytics())
  const [auditLoading, setAuditLoading] = useState(false)

  const loadAudit = useCallback(async () => {
    if (!allowed) {
      setEvents([])
      setSummary([])
      setAnalytics(defaultAnalytics())
      return
    }
    setAuditLoading(true)
    setError(null)
    try {
      const filters = {
        action: action.trim() || undefined,
        category: category.trim() || undefined,
        days,
        risk_level: risk || undefined,
        success: success === 'success' ? true : success === 'failure' ? false : undefined,
      }
      const params = selectedUserId ? { user_id: selectedUserId } : undefined
      const [eventsResponse, summaryResponse, analyticsResponse] = await Promise.all([
        api.listUserActionEvents({ limit: 150, ...filters, ...(params ?? {}) }),
        api.userActionSummary({ days, ...(params ?? {}) }),
        api.userActionAnalytics({ days, ...(params ?? {}) }),
      ])
      setEvents(eventsResponse.events)
      setSummary(summaryResponse.actions)
      setAnalytics(analyticsResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit events')
    } finally {
      setAuditLoading(false)
    }
  }, [action, allowed, category, days, risk, selectedUserId, setError, success])

  useEffect(() => {
    if (!viewer) return
    void loadAudit()
  }, [loadAudit, viewer])

  return {
    analytics,
    auditLoading,
    events,
    loadAudit,
    summary,
  }
}

type UserSecurityLoaderArgs = {
  auditAllowed: boolean
  selectedUser: UserAccessResponse | null
  setError: SetError
  usersManageAllowed: boolean
  viewer: AdminViewer | null
}

export function useAdminUserSecurityData({
  auditAllowed,
  selectedUser,
  setError,
  usersManageAllowed,
  viewer,
}: UserSecurityLoaderArgs) {
  const [sessions, setSessions] = useState<SessionResponse[]>([])
  const [loginAttempts, setLoginAttempts] = useState<LoginAttemptResponse[]>([])
  const [userSecurityLoading, setUserSecurityLoading] = useState(false)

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
  }, [auditAllowed, selectedUser, setError, usersManageAllowed])

  useEffect(() => {
    if (!viewer) return
    void loadUserSecurity()
  }, [loadUserSecurity, viewer])

  return {
    loadUserSecurity,
    loginAttempts,
    sessions,
    userSecurityLoading,
  }
}

type InvitesLoaderArgs = {
  invitesReadAllowed: boolean
  setError: SetError
  viewer: AdminViewer | null
}

export function useAdminInvitesData({
  invitesReadAllowed,
  setError,
  viewer,
}: InvitesLoaderArgs) {
  const [invites, setInvites] = useState<InviteResponse[]>([])
  const [invitesLoading, setInvitesLoading] = useState(false)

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
  }, [invitesReadAllowed, setError])

  useEffect(() => {
    if (!viewer) return
    void loadInvites()
  }, [loadInvites, viewer])

  return {
    invites,
    invitesLoading,
    loadInvites,
    setInvites,
  }
}
