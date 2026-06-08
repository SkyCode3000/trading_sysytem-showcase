import { useEffect, useMemo, useState } from 'react'
import type { RoleDefinition, UserAccessResponse } from '../../../lib/apiTypes'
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
  roleCloneDraftFromRole,
  toggleSelectedValue,
  userDraftFromUser,
} from './adminWorkspaceControllerModel'
import {
  useAdminAuditData,
  useAdminDirectoryData,
  useAdminInvitesData,
  useAdminUserSecurityData,
} from './useAdminWorkspaceDataLoaders'
import { useAdminWorkspaceMutations } from './useAdminWorkspaceMutations'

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

  const {
    deleteSelectedRole,
    disableSelectedUser,
    issueEmailVerification,
    issuePasswordReset,
    revokeInvite,
    revokeUserSession,
    revokeUserSessions,
    saveInviteDraft,
    saveRoleDraft,
    saveUserDraft,
  } = useAdminWorkspaceMutations({
    inviteDraft,
    loadAudit,
    loadInvites,
    loadUserSecurity,
    loadUsersAndRoles,
    roleDraft,
    roleModalMode,
    selectedRole,
    selectedUser,
    setError,
    setFeedback,
    setInviteModalOpen,
    setInvites,
    setIssuedToken,
    setRoleModalMode,
    setRoles,
    setSaving,
    setSelectedRoleName,
    setSelectedUserId,
    setUserModalMode,
    setUsers,
    userDraft,
    userModalMode,
    viewerId: viewer?.id,
  })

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
