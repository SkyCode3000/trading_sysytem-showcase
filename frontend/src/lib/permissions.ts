export const appPermissions = {
  workspace: {
    manage: 'workspace.manage',
    read: 'workspace.read',
  },
  bot: {
    control: 'bot.control',
    read: 'bot.read',
    write: 'bot.write',
  },
  marketData: {
    read: 'market_data.read',
    write: 'market_data.write',
  },
  optimizer: {
    manage: 'optimizer.manage',
    read: 'optimizer.read',
    run: 'optimizer.run',
  },
  strategy: {
    certify: 'strategy.certify',
    compile: 'strategy.compile',
    delete: 'strategy.delete',
    import: 'strategy.import',
    read: 'strategy.read',
    write: 'strategy.write',
  },
  users: {
    audit: 'users.audit',
    manageRoles: 'users.manage_roles',
    manageUsers: 'users.manage',
    readUsers: 'users.read',
  },
  telegram: {
    control: 'telegram.control',
    manage: 'telegram.manage',
    read: 'telegram.read',
  },
  ai: {
    manage: 'ai.manage',
    use: 'ai.use',
    useProjectGateway: 'ai.use_project_gateway',
  },
  system: {
    maintain: 'system.maintain',
    read: 'system.read',
  },
} as const

export type PermissionViewer = {
  isAdmin?: boolean
  is_admin?: boolean
  permissions?: string[]
} | null | undefined

export const hasPermission = (viewer: PermissionViewer, permission: string) =>
  Boolean(viewer?.isAdmin || viewer?.is_admin || viewer?.permissions?.includes(permission))

export const hasAnyPermission = (viewer: PermissionViewer, permissions: string[]) =>
  permissions.some((permission) => hasPermission(viewer, permission))

export const hasEveryPermission = (viewer: PermissionViewer, permissions: string[]) =>
  permissions.every((permission) => hasPermission(viewer, permission))
