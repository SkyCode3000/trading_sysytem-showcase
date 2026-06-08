import type { GlobalSetting, GlobalSettingValueType } from '../../../lib/apiTypes'

export type DraftState = Record<string, { note: string; value: string }>
export type SettingsScope = 'essential' | 'overrides' | 'secrets' | 'all'

const ESSENTIAL_SETTING_KEYS = new Set([
  'server.host',
  'server.port',
  'server.environment',
  'api.max_body_bytes',
  'api.rate_limit_per_sec',
  'auth.jwt_secret',
  'auth.access_token_ttl_minutes',
  'auth.refresh_token_ttl_days',
  'ai.openrouter_model',
  'ai.openrouter_token',
  'optimizer.default_execution_mode',
  'optimizer.max_concurrent_runs',
  'optimizer.gpu_enabled',
  'telegram.bot_token',
  'telegram.delivery_enabled',
  'speech.enabled',
  'speech.provider',
  'speech.max_bytes',
])

const ESSENTIAL_KEY_PATTERN =
  /(^server\.|^auth\.|openrouter|telegram|jwt|token|secret|password|api\.max_body|api\.rate_limit|optimizer\.(default|execution|gpu|max_concurrent)|gpu\.(enabled|device|mode|backend|cuda)|speech\.(enabled|provider|max_|timeout))/

export function isEssentialSetting(setting: GlobalSetting) {
  const key = setting.key.toLowerCase()
  return (
    setting.source === 'override' ||
    setting.secret ||
    !setting.configured ||
    ESSENTIAL_SETTING_KEYS.has(key) ||
    ESSENTIAL_KEY_PATTERN.test(key)
  )
}

export function settingMatchesScope(setting: GlobalSetting, scope: SettingsScope) {
  if (scope === 'all') return true
  if (scope === 'overrides') return setting.source === 'override'
  if (scope === 'secrets') return setting.secret
  return isEssentialSetting(setting)
}

export function settingMatchesQuery(setting: GlobalSetting, normalizedQuery: string) {
  return [
    setting.key,
    setting.label,
    setting.description,
    setting.category,
    setting.env_vars.join(' '),
    setting.source_file,
  ]
    .join(' ')
    .toLowerCase()
    .includes(normalizedQuery)
}

export function buildCategoryCounts(settings: GlobalSetting[]) {
  const counts = new Map<string, number>()
  settings.forEach((setting) => {
    counts.set(setting.category, (counts.get(setting.category) ?? 0) + 1)
  })
  return Array.from(counts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((left, right) => formatCategoryLabel(left.category).localeCompare(formatCategoryLabel(right.category)))
}

export function groupSettingsByCategory(settings: GlobalSetting[]) {
  const groups = new Map<string, GlobalSetting[]>()
  settings.forEach((setting) => {
    const group = groups.get(setting.category) ?? []
    group.push(setting)
    groups.set(setting.category, group)
  })
  return Array.from(groups.entries())
    .map(([category, groupSettings]) => ({ category, settings: groupSettings }))
    .sort((left, right) => formatCategoryLabel(left.category).localeCompare(formatCategoryLabel(right.category)))
}

export function formatCategoryLabel(category: string) {
  return category
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function buildDrafts(settings: GlobalSetting[]): DraftState {
  return Object.fromEntries(settings.map((setting) => [setting.key, draftForSetting(setting)]))
}

export function draftForSetting(setting: GlobalSetting) {
  return {
    note: setting.note ?? '',
    value: setting.secret ? '' : valueToDraft(setting.override_value ?? setting.effective_value, setting.value_type),
  }
}

export function valueToDraft(value: unknown, type: GlobalSettingValueType) {
  if (type === 'boolean') return value === true ? 'true' : 'false'
  if (type === 'string_list') {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string').join('\n') : ''
  }
  if (type === 'json') return JSON.stringify(value ?? null, null, 2)
  if (value === null || value === undefined) return ''
  return String(value)
}

export function parseDraftValue(type: GlobalSettingValueType, value: string) {
  const trimmed = value.trim()
  if (type === 'boolean') return trimmed === 'true'
  if (type === 'integer') {
    const parsed = Number.parseInt(trimmed, 10)
    if (!Number.isFinite(parsed)) throw new Error('Enter an integer value')
    return parsed
  }
  if (type === 'number') {
    const parsed = Number.parseFloat(trimmed)
    if (!Number.isFinite(parsed)) throw new Error('Enter a number value')
    return parsed
  }
  if (type === 'string_list') {
    return trimmed
      .split(/[,\n]/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  if (type === 'json') {
    try {
      return JSON.parse(trimmed || 'null')
    } catch {
      throw new Error('Enter valid JSON')
    }
  }
  if (!trimmed) throw new Error('Enter a value')
  return trimmed
}

export function formatSettingValue(value: unknown, setting: GlobalSetting) {
  if (setting.secret) {
    return setting.configured ? 'Configured' : 'Not configured'
  }
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '[]'
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export function formatCompactSettingValue(value: unknown, setting: GlobalSetting) {
  const formatted = formatSettingValue(value, setting)
  return formatted.length > 72 ? `${formatted.slice(0, 69)}...` : formatted
}
