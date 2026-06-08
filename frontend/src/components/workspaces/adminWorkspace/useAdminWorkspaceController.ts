import { useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type { InviteResponse, RoleDefinition, UserAccessResponse } from '../../../lib/apiTypes'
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
import {
  buildAdminStats,
  buildAuditCsv,
  buildAuditCsvFilename,
  filterAdminRoles,
  filterAdminUsers,
  inviteTokenInfo,
  parseInviteExpiry,
  parseRoleRank,
  roleCloneDraftFromRole,
  tokenInfo,
  toggleSelectedValue,
  upsertRole,
  upsertUser,
  userDraftFromUser,
  userLabel,
} from './adminWorkspaceControllerModel'
import {
  useAdminAuditData,
  useAdminDirectoryData,
  useAdminInvitesData,
  useAdminUserSecurityData,
} from './useAdminWorkspaceDataLoaders'

export function useAdminWorkspaceController(viewer: AdminViewer | null) {
  const auditAllowed = canReadAudit(viewer)
  const usersReadAllowed = canReadUsers(viewer)
  const usersManageAllowed = canManageUsers(viewer)
  const rolesManageAllowed = canManageRoles(viewer)
  const rolesReadAllowed = usersReadAllowed || rolesManageAllowed
  const invitesReadAllowed = usersReadAllowed || usersManageAllowed
  const [activeTab, setActiveTab] = useState<AdminTab>(() => defaultAdminTab(viewer))
  const [auditScope, setAuditScope] = useState<AuditScope>('selected')
  const [auditDays, setAuditDays] = useState(14)
  const [auditCategory, setAuditCategory] = useState('')
  const [auditAction, setAuditAction] = useState('')
  const [auditRisk, setAuditRisk] = useState<AuditRiskFilter>('')
  const [auditSuccess, setAuditSuccess] = useState<AuditSuccessFilter>('')
  const [userQuery, setUserQuery] = useState('')
  const [roleQuery, setRoleQuery] = useState('')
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

  const {
    loadUsersAndRoles,
    loading,
    permissions,
    reloadAll,
    roles,
    selectedRole,
    selectedUser,
    setRoles,
    setSelectedRoleName,
    setSelectedUserId,
    setUsers,
    users,
  } = useAdminDirectoryData({
    rolesReadAllowed,
    setError,
    usersReadAllowed,
    viewer,
  })

  const selectedAuditUserId = auditScope === 'selected' ? selectedUser?.id : undefined
  const {
    analytics,
    auditLoading,
    events,
    loadAudit,
    summary,
  } = useAdminAuditData({
    action: auditAction,
    allowed: auditAllowed,
    category: auditCategory,
    days: auditDays,
    risk: auditRisk,
    selectedUserId: selectedAuditUserId,
    setError,
    success: auditSuccess,
    viewer,
  })
  const {
    loadUserSecurity,
    loginAttempts,
    sessions,
    userSecurityLoading,
  } = useAdminUserSecurityData({
    auditAllowed,
    selectedUser,
    setError,
    usersManageAllowed,
    viewer,
  })
  const {
    invites,
    invitesLoading,
    loadInvites,
    setInvites,
  } = useAdminInvitesData({
    invitesReadAllowed,
    setError,
    viewer,
  })

  const roleMap = useMemo(() => new Map(roles.map((role) => [role.name, role])), [roles])

  const filteredUsers = useMemo(() => filterAdminUsers(users, userQuery), [userQuery, users])

  const filteredRoles = useMemo(() => filterAdminRoles(roles, roleQuery), [roleQuery, roles])

  const stats = useMemo(() => buildAdminStats(users, roles, analytics), [analytics, roles, users])

  useEffect(() => {
    if (!viewer) return
    setActiveTab((current) => {
      if (!canOpenAdminTab(viewer, current)) return defaultAdminTab(viewer)
      return current
    })
  }, [viewer])

  const openCreateUser = () => {
    setFeedback(null)
    setUserDraft(emptyUserDraft())
    setUserModalMode('create')
  }

  const openEditUser = (item: UserAccessResponse) => {
    setFeedback(null)
    setUserDraft(userDraftFromUser(item))
    setUserModalMode('edit')
  }

  const closeUserModal = () => {
    if (!saving) setUserModalMode(null)
  }

  const toggleUserRole = (roleName: string) => {
    setUserDraft((current) => {
      return { ...current, roles: toggleSelectedValue(current.roles, roleName) }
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
      return { ...current, roles: toggleSelectedValue(current.roles, roleName) }
    })
  }

  const openEditRole = (role: RoleDefinition) => {
    setFeedback(null)
    setRoleDraft(roleDraftFromRole(role))
    setRoleModalMode('edit')
  }

  const openCloneRole = (role: RoleDefinition) => {
    setFeedback(null)
    setRoleDraft(roleCloneDraftFromRole(role))
    setRoleModalMode('create')
  }

  const closeRoleModal = () => {
    if (!saving) setRoleModalMode(null)
  }

  const toggleRolePermission = (permissionId: string) => {
    setRoleDraft((current) => {
      return { ...current, permissions: toggleSelectedValue(current.permissions, permissionId) }
    })
  }

  const saveRoleDraft = async () => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      const rank = parseRoleRank(roleDraft.rank)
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
      const expiresInDays = parseInviteExpiry(inviteDraft.expiresInDays)
      const invite = await api.createInvite({
        display_name: inviteDraft.displayName.trim() || null,
        email: inviteDraft.email.trim(),
        expires_in_days: expiresInDays,
        roles: inviteDraft.roles,
      })
      setInvites((current) => [invite, ...current.filter((item) => item.id !== invite.id)])
      setIssuedToken(inviteTokenInfo(invite))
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
    const csv = buildAuditCsv(events)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = buildAuditCsvFilename()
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
