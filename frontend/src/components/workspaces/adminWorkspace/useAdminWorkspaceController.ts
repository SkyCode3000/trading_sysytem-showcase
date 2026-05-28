import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type {
  PermissionDefinition,
  RoleDefinition,
  UserAccessResponse,
  UserActionAnalyticsResponse,
  UserActionEvent,
  UserActionSummaryItem,
} from '../../../lib/apiTypes'
import {
  emptyRoleDraft,
  emptyUserDraft,
  roleDraftFromRole,
  canReadAudit,
  type AdminTab,
  type AdminViewer,
  type AuditScope,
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
  const [activeTab, setActiveTab] = useState<AdminTab>('users')
  const [users, setUsers] = useState<UserAccessResponse[]>([])
  const [roles, setRoles] = useState<RoleDefinition[]>([])
  const [permissions, setPermissions] = useState<PermissionDefinition[]>([])
  const [events, setEvents] = useState<UserActionEvent[]>([])
  const [summary, setSummary] = useState<UserActionSummaryItem[]>([])
  const [analytics, setAnalytics] = useState<UserActionAnalyticsResponse>(() => defaultAnalytics())
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null)
  const [selectedRoleName, setSelectedRoleName] = useState<string | null>(null)
  const [auditScope, setAuditScope] = useState<AuditScope>('selected')
  const [auditDays, setAuditDays] = useState(14)
  const [userQuery, setUserQuery] = useState('')
  const [roleQuery, setRoleQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [auditLoading, setAuditLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [userModalMode, setUserModalMode] = useState<'create' | 'edit' | null>(null)
  const [roleModalMode, setRoleModalMode] = useState<'create' | 'edit' | null>(null)
  const [userDraft, setUserDraft] = useState<UserDraft>(() => emptyUserDraft())
  const [roleDraft, setRoleDraft] = useState<RoleDraft>(() => emptyRoleDraft())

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
      [item.email, item.display_name ?? '', item.status, item.roles.join(' ')]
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
      api.listUsers({ limit: 200 }),
      api.listRoles(),
      api.listPermissions(),
    ])
    setUsers(usersResponse.users)
    setRoles(rolesResponse.roles)
    setPermissions(permissionsResponse.permissions)
    setSelectedUserId((current) => current ?? usersResponse.users[0]?.id ?? null)
    setSelectedRoleName((current) => current ?? rolesResponse.roles[0]?.name ?? null)
  }, [])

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
      const params = selectedAuditUserId ? { user_id: selectedAuditUserId } : undefined
      const [eventsResponse, summaryResponse, analyticsResponse] = await Promise.all([
        api.listUserActionEvents({ limit: 150, ...(params ?? {}) }),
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
  }, [auditAllowed, auditDays, selectedAuditUserId])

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
    void loadAudit()
  }, [loadAudit, viewer])

  const openCreateUser = () => {
    setFeedback(null)
    setUserDraft(emptyUserDraft())
    setUserModalMode('create')
  }

  const openEditUser = (item: UserAccessResponse) => {
    setFeedback(null)
    setUserDraft({
      email: item.email,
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
              email: userDraft.email,
              password: userDraft.password,
              roles: userDraft.roles,
              status: userDraft.status,
            })
          : selectedUser
            ? await api.updateUser(selectedUser.id, {
                display_name: userDraft.displayName || null,
                email: userDraft.email,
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
    const ok = window.confirm(`Disable ${selectedUser.email}? The user will lose access immediately.`)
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

  return {
    activeTab,
    analytics,
    auditDays,
    auditLoading,
    auditScope,
    disableSelectedUser,
    error,
    events,
    feedback,
    filteredRoles,
    filteredUsers,
    loading,
    loadAudit,
    openCloneRole,
    openCreateRole,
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
    saveUserDraft,
    saving,
    selectedRole,
    selectedUser,
    setActiveTab,
    setAuditDays,
    setAuditScope,
    setError,
    setFeedback,
    setRoleDraft,
    setRoleQuery,
    setSelectedRoleName,
    setSelectedUserId,
    setUserDraft,
    setUserQuery,
    stats,
    summary,
    toggleRolePermission,
    toggleUserRole,
    userDraft,
    userModalMode,
    userQuery,
    users,
    closeRoleModal,
    closeUserModal,
    deleteSelectedRole,
  }
}
