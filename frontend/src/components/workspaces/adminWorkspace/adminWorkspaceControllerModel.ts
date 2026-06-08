import type {
  InviteResponse,
  RoleDefinition,
  SecurityTokenResponse,
  UserAccessResponse,
  UserActionAnalyticsResponse,
  UserActionEvent,
} from '../../../lib/apiTypes'
import { roleDraftFromRole, type IssuedSecurityToken, type RoleDraft, type UserDraft } from './types'

export type AdminWorkspaceStats = {
  active: number
  admins: number
  customRoles: number
  disabled: number
  failedEvents: number
  roles: number
  total: number
}

const normalizeQuery = (query: string) => query.trim().toLowerCase()

export const upsertUser = (users: UserAccessResponse[], next: UserAccessResponse) => {
  const exists = users.some((item) => item.id === next.id)
  if (!exists) return [next, ...users]
  return users.map((item) => (item.id === next.id ? next : item))
}

export const upsertRole = (roles: RoleDefinition[], next: RoleDefinition) => {
  const exists = roles.some((item) => item.name === next.name)
  const updated = exists
    ? roles.map((item) => (item.name === next.name ? next : item))
    : [...roles, next]
  return [...updated].sort((left, right) => right.rank - left.rank || left.name.localeCompare(right.name))
}

export const userLabel = (user: UserAccessResponse) =>
  user.display_name || user.login_name || user.email || 'user'

export const defaultAnalytics = (): UserActionAnalyticsResponse => ({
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

export const userDraftFromUser = (user: UserAccessResponse): UserDraft => ({
  displayName: user.display_name ?? '',
  email: user.email ?? '',
  loginName: user.login_name ?? '',
  password: '',
  roles: user.roles.length > 0 ? user.roles : ['viewer'],
  status: user.status,
})

export const roleCloneDraftFromRole = (role: RoleDefinition): RoleDraft => ({
  ...roleDraftFromRole(role),
  displayName: `${role.display_name} copy`,
  name: `${role.name}_copy`,
  rank: String(Math.min(role.rank, 850)),
})

export const toggleSelectedValue = (current: string[], value: string) => {
  const exists = current.includes(value)
  const next = exists ? current.filter((item) => item !== value) : [...current, value]
  return next.length > 0 ? next : current
}

export const filterAdminUsers = (users: UserAccessResponse[], query: string) => {
  const normalized = normalizeQuery(query)
  if (!normalized) return users
  return users.filter((item) =>
    [item.login_name ?? '', item.email ?? '', item.display_name ?? '', item.status, item.roles.join(' ')]
      .join(' ')
      .toLowerCase()
      .includes(normalized),
  )
}

export const filterAdminRoles = (roles: RoleDefinition[], query: string) => {
  const normalized = normalizeQuery(query)
  if (!normalized) return roles
  return roles.filter((item) =>
    [item.name, item.display_name, item.description, item.permissions.join(' ')]
      .join(' ')
      .toLowerCase()
      .includes(normalized),
  )
}

export const buildAdminStats = (
  users: UserAccessResponse[],
  roles: RoleDefinition[],
  analytics: UserActionAnalyticsResponse,
): AdminWorkspaceStats => {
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
}

export const parseRoleRank = (rankDraft: string) => {
  const rank = Number.parseInt(rankDraft, 10)
  if (Number.isNaN(rank)) throw new Error('Role rank must be a number')
  return rank
}

export const parseInviteExpiry = (expiresInDaysDraft: string) => {
  const expiresInDays = Number.parseInt(expiresInDaysDraft, 10)
  if (Number.isNaN(expiresInDays) || expiresInDays < 1 || expiresInDays > 90) {
    throw new Error('Invite expiry must be 1-90 days')
  }
  return expiresInDays
}

export const tokenInfo = (
  kind: IssuedSecurityToken['kind'],
  response: SecurityTokenResponse,
): IssuedSecurityToken => ({
  expiresAt: response.expires_at,
  kind,
  token: response.token,
  url: response.url,
})

export const inviteTokenInfo = (invite: InviteResponse): IssuedSecurityToken | null => {
  if (!invite.invite_token || !invite.invite_url) return null
  return {
    expiresAt: invite.expires_at,
    kind: 'invite',
    token: invite.invite_token,
    url: invite.invite_url,
  }
}

export const AUDIT_CSV_HEADERS = [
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
] as const

export const escapeCsvValue = (value: unknown) => {
  const text = value == null ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export const auditEventCsvRow = (event: UserActionEvent) => [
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
]

export const buildAuditCsv = (events: UserActionEvent[]) => {
  const rows = [AUDIT_CSV_HEADERS, ...events.map(auditEventCsvRow)]
  return rows.map((row) => row.map(escapeCsvValue).join(',')).join('\n')
}

export const buildAuditCsvFilename = (date = new Date()) =>
  `audit-events-${date.toISOString().slice(0, 10)}.csv`
