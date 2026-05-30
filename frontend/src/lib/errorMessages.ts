const MISSING_PERMISSION_PATTERN = /Missing permission ['"]([^'"]+)['"]/i

const permissionLabels: Record<string, string> = {
  'ai.manage': 'AI administration',
  'ai.use': 'AI features',
  'bot.control': 'bot controls',
  'bot.read': 'bots',
  'bot.write': 'bot editing',
  'market_data.read': 'market data',
  'optimizer.manage': 'scan management',
  'optimizer.read': 'scans',
  'optimizer.run': 'scan runs',
  'strategy.certify': 'strategy certification',
  'strategy.compile': 'strategy compile and backtest',
  'strategy.delete': 'strategy deletion',
  'strategy.import': 'strategy import',
  'strategy.read': 'strategies',
  'strategy.write': 'strategy editing',
  'system.maintain': 'system maintenance',
  'system.read': 'system diagnostics',
  'telegram.control': 'Telegram controls',
  'telegram.manage': 'Telegram administration',
  'telegram.read': 'Telegram',
  'users.audit': 'audit logs',
  'users.manage': 'user management',
  'users.manage_roles': 'role management',
  'users.read': 'users',
  'workspace.read': 'workspace navigation',
}

export const extractMissingPermission = (message: string | null | undefined) => {
  if (!message) return null
  return message.match(MISSING_PERMISSION_PATTERN)?.[1] ?? null
}

export const permissionDisplayName = (permission: string) =>
  permissionLabels[permission] ?? permission

export const permissionDeniedMessage = (permission?: string | null) => {
  const label = permission ? permissionDisplayName(permission) : 'this action'
  const detail = permission ? ` Required permission: ${permission}.` : ''
  return `You do not have access to ${label}. Ask an administrator to update your role.${detail}`
}

export const toUserFacingErrorMessage = (message: string | null | undefined) => {
  if (!message) return message ?? null
  const permission = extractMissingPermission(message)
  if (permission) return permissionDeniedMessage(permission)
  return message
}

export const errorMessageFromUnknown = (error: unknown, fallback: string) =>
  error instanceof Error ? toUserFacingErrorMessage(error.message) ?? fallback : fallback
