import type { RoleDefinition } from '../../../lib/apiTypes'
import { appPermissions, hasPermission } from '../../../lib/permissions'

export type AdminTab =
  | 'users'
  | 'roles'
  | 'invites'
  | 'audit'
  | 'integrations'
  | 'settings'
  | 'resources'
  | 'logs'
  | 'database'
  | 'terminal'
export type AuditScope = 'selected' | 'all'
export type AuditRiskFilter = '' | 'read_only' | 'low' | 'medium' | 'high'
export type AuditSuccessFilter = '' | 'success' | 'failure'

export type AdminViewer = {
  id: string
  isAdmin: boolean
  permissions: string[]
}

export type UserDraft = {
  loginName: string
  email: string
  password: string
  displayName: string
  status: string
  roles: string[]
}

export type RoleDraft = {
  name: string
  displayName: string
  description: string
  rank: string
  permissions: string[]
}

export type InviteDraft = {
  email: string
  displayName: string
  expiresInDays: string
  roles: string[]
}

export type IssuedSecurityToken = {
  kind: 'password_reset' | 'email_verification' | 'invite'
  token: string
  url: string
  expiresAt: string
}

export const adminPermissions = appPermissions.users
export const systemPermissions = appPermissions.system
export const aiPermissions = appPermissions.ai
export const telegramPermissions = appPermissions.telegram

export const emptyUserDraft = (): UserDraft => ({
  loginName: '',
  email: '',
  password: '',
  displayName: '',
  status: 'active',
  roles: ['viewer'],
})

export const emptyRoleDraft = (): RoleDraft => ({
  name: '',
  displayName: '',
  description: '',
  rank: '400',
  permissions: ['workspace.read'],
})

export const emptyInviteDraft = (): InviteDraft => ({
  email: '',
  displayName: '',
  expiresInDays: '7',
  roles: ['viewer'],
})

export const roleDraftFromRole = (role: RoleDefinition): RoleDraft => ({
  name: role.name,
  displayName: role.display_name,
  description: role.description,
  rank: String(role.rank),
  permissions: role.permissions,
})

export const userHasPermission = (viewer: AdminViewer | null, permission: string) =>
  hasPermission(viewer, permission)

export const canOpenAdminWorkspace = (viewer: AdminViewer | null) =>
  Boolean(
    viewer?.isAdmin ||
      userHasPermission(viewer, adminPermissions.readUsers) ||
      userHasPermission(viewer, adminPermissions.manageUsers) ||
      userHasPermission(viewer, adminPermissions.manageRoles) ||
      userHasPermission(viewer, adminPermissions.audit) ||
      userHasPermission(viewer, aiPermissions.manage) ||
      userHasPermission(viewer, telegramPermissions.read) ||
      userHasPermission(viewer, telegramPermissions.manage) ||
      userHasPermission(viewer, systemPermissions.read) ||
      userHasPermission(viewer, systemPermissions.maintain),
  )

export const canManageUsers = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.manageUsers)

export const canReadUsers = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.readUsers)

export const canManageRoles = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.manageRoles)

export const canReadAudit = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.audit)

export const canReadGlobalSettings = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, systemPermissions.read) ||
  userHasPermission(viewer, systemPermissions.maintain)

export const canManageGlobalSettings = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, systemPermissions.maintain)

export const canReadIntegrations = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, aiPermissions.manage) ||
  userHasPermission(viewer, telegramPermissions.read) ||
  userHasPermission(viewer, telegramPermissions.manage)

export const canManageAiSettings = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, aiPermissions.manage)

export const canManageTelegramSettings = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, telegramPermissions.manage)

export const canOpenAdminTab = (viewer: AdminViewer | null, tab: AdminTab) => {
  switch (tab) {
    case 'users':
      return canReadUsers(viewer) || canManageUsers(viewer)
    case 'roles':
      return canManageRoles(viewer)
    case 'invites':
      return canReadUsers(viewer) || canManageUsers(viewer)
    case 'audit':
      return canReadAudit(viewer)
    case 'integrations':
      return canReadIntegrations(viewer)
    case 'settings':
    case 'resources':
    case 'logs':
    case 'database':
      return canReadGlobalSettings(viewer)
    case 'terminal':
      return canManageGlobalSettings(viewer)
    default:
      return false
  }
}

export const defaultAdminTab = (viewer: AdminViewer | null): AdminTab => {
  if (canReadUsers(viewer) || canManageUsers(viewer)) return 'users'
  if (canManageRoles(viewer)) return 'roles'
  if (canReadAudit(viewer)) return 'audit'
  if (canReadIntegrations(viewer)) return 'integrations'
  if (canReadGlobalSettings(viewer)) return 'settings'
  if (canManageGlobalSettings(viewer)) return 'terminal'
  return 'users'
}
