import type { RoleDefinition } from '../../../lib/apiTypes'

export type AdminTab = 'users' | 'roles' | 'audit'
export type AuditScope = 'selected' | 'all'

export type AdminViewer = {
  id: string
  isAdmin: boolean
  permissions: string[]
}

export type UserDraft = {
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

export const adminPermissions = {
  audit: 'users.audit',
  manageRoles: 'users.manage_roles',
  manageUsers: 'users.manage',
  readUsers: 'users.read',
} as const

export const emptyUserDraft = (): UserDraft => ({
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

export const roleDraftFromRole = (role: RoleDefinition): RoleDraft => ({
  name: role.name,
  displayName: role.display_name,
  description: role.description,
  rank: String(role.rank),
  permissions: role.permissions,
})

export const userHasPermission = (viewer: AdminViewer | null, permission: string) =>
  Boolean(viewer?.permissions.includes(permission))

export const canOpenAdminWorkspace = (viewer: AdminViewer | null) =>
  Boolean(
    viewer?.isAdmin ||
      userHasPermission(viewer, adminPermissions.readUsers) ||
      userHasPermission(viewer, adminPermissions.manageUsers) ||
      userHasPermission(viewer, adminPermissions.manageRoles) ||
      userHasPermission(viewer, adminPermissions.audit),
  )

export const canManageUsers = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.manageUsers)

export const canManageRoles = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.manageRoles)

export const canReadAudit = (viewer: AdminViewer | null) =>
  userHasPermission(viewer, adminPermissions.audit)
