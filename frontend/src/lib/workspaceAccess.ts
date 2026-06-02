import type { TranslationKey } from '../i18n'
import type { WorkspaceTab } from './userSettings'
import {
  appPermissions,
  hasAnyPermission,
  hasEveryPermission,
  type PermissionViewer,
} from './permissions'

type WorkspaceAccessRule = {
  all?: string[]
  any?: string[]
  label: string
  labelKey: TranslationKey
}

export const workspaceAccessRules = {
  strategies: {
    all: [appPermissions.workspace.read, appPermissions.strategy.read],
    label: 'Strategies',
    labelKey: 'workspace.strategies.label',
  },
  studio: {
    all: [appPermissions.workspace.read, appPermissions.strategy.read],
    label: 'Studio',
    labelKey: 'workspace.studio.label',
  },
  scan: {
    all: [
      appPermissions.workspace.read,
      appPermissions.strategy.read,
      appPermissions.optimizer.read,
    ],
    label: 'Scan',
    labelKey: 'workspace.scan.label',
  },
  bots: {
    all: [appPermissions.workspace.read, appPermissions.bot.read],
    label: 'Bots',
    labelKey: 'workspace.bots.label',
  },
  telegram: {
    all: [appPermissions.workspace.read, appPermissions.telegram.read],
    label: 'Telegram',
    labelKey: 'workspace.telegram.label',
  },
  library: {
    all: [appPermissions.workspace.read, appPermissions.strategy.import],
    label: 'TV Library',
    labelKey: 'workspace.library.label',
  },
  imports: {
    all: [appPermissions.workspace.read, appPermissions.system.maintain],
    label: 'Imported Corpus',
    labelKey: 'workspace.imports.label',
  },
  admin: {
    any: [
      appPermissions.users.readUsers,
      appPermissions.users.manageUsers,
      appPermissions.users.manageRoles,
      appPermissions.users.audit,
      appPermissions.ai.manage,
      appPermissions.telegram.read,
      appPermissions.telegram.manage,
      appPermissions.system.read,
      appPermissions.system.maintain,
    ],
    label: 'Admin',
    labelKey: 'workspace.admin.label',
  },
} satisfies Record<WorkspaceTab, WorkspaceAccessRule>

const workspaceAccessRulesByTab: Record<WorkspaceTab, WorkspaceAccessRule> = workspaceAccessRules

const workspaceAccessOrder: WorkspaceTab[] = [
  'strategies',
  'studio',
  'scan',
  'bots',
  'telegram',
  'library',
  'admin',
  'imports',
]

export const workspaceRequiredPermissions = (tab: WorkspaceTab) => {
  const rule = workspaceAccessRulesByTab[tab]
  return [...(rule.all ?? []), ...(rule.any ?? [])]
}

export const canAccessWorkspace = (viewer: PermissionViewer, tab: WorkspaceTab) => {
  const rule = workspaceAccessRulesByTab[tab]
  if (!viewer) return false
  if (viewer.isAdmin || viewer.is_admin) return true
  if (rule.all && !hasEveryPermission(viewer, rule.all)) return false
  if (rule.any && !hasAnyPermission(viewer, rule.any)) return false
  return true
}

export const firstAccessibleWorkspace = (viewer: PermissionViewer) =>
  workspaceAccessOrder.find((tab) => canAccessWorkspace(viewer, tab)) ?? null

export const workspaceAccessDeniedMessage = (tab: WorkspaceTab) => {
  const rule = workspaceAccessRulesByTab[tab]
  const required = workspaceRequiredPermissions(tab).join(', ')
  const detail = required ? ` Required: ${required}.` : ''
  return `You do not have access to ${rule.label}.${detail} Ask an administrator to update your role.`
}
