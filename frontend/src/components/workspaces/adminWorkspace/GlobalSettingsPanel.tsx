import {
  AlertTriangle,
  ChevronDown,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type { GlobalSetting, GlobalSettingValueType } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, LoadingBlock, RiskPill, ScopeButton, StatusBanner } from './AdminPrimitives'

type DraftState = Record<string, { note: string; value: string }>
type SettingsScope = 'essential' | 'overrides' | 'secrets' | 'all'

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

export default function GlobalSettingsPanel({ canManage }: { canManage: boolean }) {
  const [settings, setSettings] = useState<GlobalSetting[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [scope, setScope] = useState<SettingsScope>('essential')
  const [drafts, setDrafts] = useState<DraftState>({})

  const loadSettings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await api.listGlobalSettings()
      setSettings(response.settings)
      setDrafts(buildDrafts(response.settings))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load global settings')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadSettings()
  }, [loadSettings])

  const scopeCounts = useMemo(
    () => ({
      essential: settings.filter(isEssentialSetting).length,
      overrides: settings.filter((item) => item.source === 'override').length,
      secrets: settings.filter((item) => item.secret).length,
      all: settings.length,
    }),
    [settings],
  )
  const matched = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    const scoped = normalized ? settings : settings.filter((item) => settingMatchesScope(item, scope))
    return scoped.filter((item) => {
      if (!normalized) return true
      return settingMatchesQuery(item, normalized)
    })
  }, [query, scope, settings])
  const categoryCounts = useMemo(() => buildCategoryCounts(matched), [matched])
  const filtered = useMemo(
    () => matched.filter((item) => category === 'all' || item.category === category),
    [category, matched],
  )
  const groupedSettings = useMemo(() => groupSettingsByCategory(filtered), [filtered])

  useEffect(() => {
    if (category === 'all') return
    if (categoryCounts.some((item) => item.category === category)) return
    setCategory('all')
  }, [category, categoryCounts])

  const updateDraft = (key: string, patch: Partial<{ note: string; value: string }>) => {
    setDrafts((current) => ({
      ...current,
      [key]: { ...(current[key] ?? { note: '', value: '' }), ...patch },
    }))
  }

  const saveSetting = async (setting: GlobalSetting) => {
    const draft = drafts[setting.key]
    if (!draft) return
    setSavingKey(setting.key)
    setError(null)
    setFeedback(null)
    try {
      const value = parseDraftValue(setting.value_type, draft.value)
      const updated = await api.updateGlobalSetting(setting.key, {
        value,
        note: draft.note.trim() || null,
      })
      setSettings((current) => current.map((item) => (item.key === updated.key ? updated : item)))
      setDrafts((current) => ({ ...current, [updated.key]: draftForSetting(updated) }))
      setFeedback(`${setting.label} saved`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save global setting')
    } finally {
      setSavingKey(null)
    }
  }

  const resetSetting = async (setting: GlobalSetting) => {
    const ok = window.confirm(`Reset ${setting.label} to env/default value?`)
    if (!ok) return
    setSavingKey(setting.key)
    setError(null)
    setFeedback(null)
    try {
      const updated = await api.resetGlobalSetting(setting.key)
      setSettings((current) => current.map((item) => (item.key === updated.key ? updated : item)))
      setDrafts((current) => ({ ...current, [updated.key]: draftForSetting(updated) }))
      setFeedback(`${setting.label} reset`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset global setting')
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      <div className="space-y-2 border-b border-border/60 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="relative w-72 max-w-full shrink-0">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search settings"
                size="sm"
                className="h-9 pl-8"
                aria-label="Search global settings"
              />
            </div>
            <div className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-1">
              <SlidersHorizontal size={14} className="mx-1 shrink-0 text-muted-foreground" />
              <SettingScopeButton
                active={scope === 'essential'}
                count={scopeCounts.essential}
                label="Essentials"
                onClick={() => setScope('essential')}
              />
              <SettingScopeButton
                active={scope === 'overrides'}
                count={scopeCounts.overrides}
                label="Overrides"
                onClick={() => setScope('overrides')}
              />
              <SettingScopeButton
                active={scope === 'secrets'}
                count={scopeCounts.secrets}
                label="Secrets"
                onClick={() => setScope('secrets')}
              />
              <SettingScopeButton
                active={scope === 'all'}
                count={scopeCounts.all}
                label="All"
                onClick={() => setScope('all')}
              />
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadSettings()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
            Reload
          </Button>
        </div>
      </div>

      {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
      {feedback ? (
        <StatusBanner tone="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      <div className="grid gap-3 p-3 lg:grid-cols-[220px_minmax(0,1fr)]">
        {!loading && matched.length > 0 ? (
          <CategorySidebar
            activeCategory={category}
            categories={categoryCounts}
            total={matched.length}
            onSelect={setCategory}
          />
        ) : null}
        <div className="min-w-0 space-y-2">
          {loading ? (
            <LoadingBlock label="Loading global settings" />
          ) : filtered.length === 0 ? (
            <EmptyBlock label="No settings match the filter" />
          ) : (
            groupedSettings.map((group) => (
              <section key={group.category} className="space-y-2">
                <div className="flex min-h-9 items-center justify-between gap-3 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] px-3">
                  <div className="min-w-0 truncate text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {formatCategoryLabel(group.category)}
                  </div>
                  <span className="rounded-full border border-border/60 bg-background/30 px-2 py-0.5 text-[11px] text-muted-foreground">
                    {group.settings.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {group.settings.map((setting) => (
                    <SettingRow
                      key={setting.key}
                      canManage={canManage}
                      draft={drafts[setting.key] ?? draftForSetting(setting)}
                      saving={savingKey === setting.key}
                      setting={setting}
                      onDraftChange={(patch) => updateDraft(setting.key, patch)}
                      onReset={() => void resetSetting(setting)}
                      onSave={() => void saveSetting(setting)}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </section>
  )
}

function SettingScopeButton({
  active,
  count,
  label,
  onClick,
}: {
  active: boolean
  count: number
  label: string
  onClick: () => void
}) {
  return (
    <ScopeButton
      active={active}
      label={`${label} ${count}`}
      onClick={onClick}
    />
  )
}

function CategorySidebar({
  activeCategory,
  categories,
  onSelect,
  total,
}: {
  activeCategory: string
  categories: Array<{ category: string; count: number }>
  onSelect: (category: string) => void
  total: number
}) {
  return (
    <aside className="min-w-0 rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-2 lg:sticky lg:top-[5rem] lg:self-start">
      <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        Categories
      </div>
      <nav className="flex gap-1 overflow-x-auto lg:block lg:max-h-[calc(100vh-11rem)] lg:space-y-1 lg:overflow-y-auto lg:pr-1">
        <CategoryButton
          active={activeCategory === 'all'}
          count={total}
          label="All"
          onClick={() => onSelect('all')}
        />
        {categories.map((item) => (
          <CategoryButton
            key={item.category}
            active={activeCategory === item.category}
            count={item.count}
            label={formatCategoryLabel(item.category)}
            onClick={() => onSelect(item.category)}
          />
        ))}
      </nav>
    </aside>
  )
}

function CategoryButton({
  active,
  count,
  label,
  onClick,
}: {
  active: boolean
  count: number
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Category ${label}, ${count} settings`}
      className={cn(
        'flex min-h-8 w-full min-w-max items-center justify-between gap-3 rounded-lg border px-2.5 text-left text-xs transition lg:min-w-0',
        active
          ? 'border-primary/24 bg-primary/10 text-primary'
          : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground',
      )}
    >
      <span className="truncate font-medium">{label}</span>
      <span className="shrink-0 rounded-full border border-current/20 px-1.5 py-0.5 text-[10px]">
        {count}
      </span>
    </button>
  )
}

function SettingRow({
  canManage,
  draft,
  onDraftChange,
  onReset,
  onSave,
  saving,
  setting,
}: {
  canManage: boolean
  draft: { note: string; value: string }
  onDraftChange: (patch: Partial<{ note: string; value: string }>) => void
  onReset: () => void
  onSave: () => void
  saving: boolean
  setting: GlobalSetting
}) {
  const [expanded, setExpanded] = useState(false)
  const changed = draft.value !== draftForSetting(setting).value || draft.note !== (setting.note ?? '')
  const editable = canManage && setting.editable

  return (
    <div
      className={cn(
        'rounded-lg border bg-[hsl(var(--surface-soft)/0.18)] p-2.5 transition',
        changed ? 'border-primary/28 bg-primary/5' : 'border-border/60',
      )}
    >
      <div className="grid gap-2 xl:grid-cols-[minmax(220px,0.9fr)_minmax(260px,1fr)_minmax(220px,0.72fr)_auto] xl:items-center">
        <button
          type="button"
          onClick={() => setExpanded((current) => !current)}
          className="min-w-0 text-left"
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Hide' : 'Show'} details for ${setting.label}`}
        >
          <div className="flex min-w-0 items-center gap-2">
            <ChevronDown
              size={14}
              className={cn('shrink-0 text-muted-foreground transition-transform', expanded && 'rotate-180')}
            />
            <span className="truncate text-sm font-semibold text-foreground">{setting.label}</span>
          </div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pl-6 text-[11px] text-muted-foreground">
            <span className="max-w-full truncate">{setting.key}</span>
            {setting.env_vars.length > 0 ? (
              <span className="max-w-full truncate">Env: {setting.env_vars.join(', ')}</span>
            ) : null}
          </div>
        </button>

        <SettingEditor
          disabled={!editable || saving}
          setting={setting}
          value={draft.value}
          compact={!expanded}
          onChange={(value) => onDraftChange({ value })}
        />

        <div className="min-w-0">
          <div className="truncate text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
            Effective
          </div>
          <div className="mt-0.5 truncate text-xs text-foreground" title={formatSettingValue(setting.effective_value, setting)}>
            {formatCompactSettingValue(setting.effective_value, setting)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <SourcePill source={setting.source} />
            {setting.restart_required ? <RiskPill risk="medium" /> : null}
            {setting.secret ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <ShieldAlert size={11} />
                secret
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={onReset}
            disabled={!editable || setting.source !== 'override' || saving}
          >
            <RotateCcw size={13} />
            Reset
          </Button>
          <Button variant="primary" size="xs" onClick={onSave} disabled={!editable || !changed || saving}>
            <Save size={13} />
            Save
          </Button>
        </div>
      </div>

      {expanded ? (
        <div className="mt-2 grid gap-2 border-t border-border/50 pt-2 lg:grid-cols-[minmax(0,1fr)_minmax(240px,0.65fr)]">
          <div className="min-w-0 space-y-2">
            <p className="text-xs leading-5 text-muted-foreground">{setting.description}</p>
            <Input
              value={draft.note}
              onChange={(event) => onDraftChange({ note: event.target.value })}
              placeholder="Change note"
              size="sm"
              disabled={!editable || saving}
              aria-label={`Change note for ${setting.label}`}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <InfoLine label="Type" value={setting.value_type} />
            <InfoLine label="Source file" value={setting.source_file} />
            <InfoLine label="Env/default" value={formatSettingValue(setting.env_value, setting)} />
            {setting.override_value !== null && setting.override_value !== undefined ? (
              <InfoLine label="Override" value={formatSettingValue(setting.override_value, setting)} />
            ) : null}
            {setting.restart_required ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-400/24 bg-amber-400/10 p-2 text-xs text-amber-100">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                Applied after service restart or subsystem reload.
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SettingEditor({
  compact,
  disabled,
  onChange,
  setting,
  value,
}: {
  compact: boolean
  disabled: boolean
  onChange: (value: string) => void
  setting: GlobalSetting
  value: string
}) {
  if (setting.value_type === 'boolean') {
    return (
      <Select
        value={value || 'false'}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="h-9"
        aria-label={`Value for ${setting.label}`}
      >
        <option value="true">true</option>
        <option value="false">false</option>
      </Select>
    )
  }

  if (setting.value_type === 'json' || setting.value_type === 'string_list') {
    return (
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        aria-label={`Value for ${setting.label}`}
        spellCheck={false}
        className={cn(
          'w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60',
          compact ? 'min-h-16' : 'min-h-28',
          setting.value_type === 'json' && 'font-mono text-xs leading-5',
        )}
      />
    )
  }

  return (
    <Input
      value={value}
      type={setting.secret ? 'password' : setting.value_type === 'integer' || setting.value_type === 'number' ? 'number' : 'text'}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled}
      size="sm"
      className="h-9"
      min={setting.min ?? undefined}
      max={setting.max ?? undefined}
      placeholder={setting.secret ? 'Enter new secret value' : undefined}
      aria-label={`Value for ${setting.label}`}
    />
  )
}

function SourcePill({ source }: { source: string }) {
  const active = source === 'override'
  return (
    <span
      className={cn(
        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
        active
          ? 'border-primary/22 bg-primary/10 text-primary'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground',
      )}
    >
      {source}
    </span>
  )
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 text-xs">
      <div className="text-[11px] uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div className="mt-0.5 break-words text-foreground">{value}</div>
    </div>
  )
}

function isEssentialSetting(setting: GlobalSetting) {
  const key = setting.key.toLowerCase()
  return (
    setting.source === 'override' ||
    setting.secret ||
    !setting.configured ||
    ESSENTIAL_SETTING_KEYS.has(key) ||
    ESSENTIAL_KEY_PATTERN.test(key)
  )
}

function settingMatchesScope(setting: GlobalSetting, scope: SettingsScope) {
  if (scope === 'all') return true
  if (scope === 'overrides') return setting.source === 'override'
  if (scope === 'secrets') return setting.secret
  return isEssentialSetting(setting)
}

function settingMatchesQuery(setting: GlobalSetting, normalizedQuery: string) {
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

function buildCategoryCounts(settings: GlobalSetting[]) {
  const counts = new Map<string, number>()
  settings.forEach((setting) => {
    counts.set(setting.category, (counts.get(setting.category) ?? 0) + 1)
  })
  return Array.from(counts.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((left, right) => formatCategoryLabel(left.category).localeCompare(formatCategoryLabel(right.category)))
}

function groupSettingsByCategory(settings: GlobalSetting[]) {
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

function formatCategoryLabel(category: string) {
  return category
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function buildDrafts(settings: GlobalSetting[]): DraftState {
  return Object.fromEntries(settings.map((setting) => [setting.key, draftForSetting(setting)]))
}

function draftForSetting(setting: GlobalSetting) {
  return {
    note: setting.note ?? '',
    value: setting.secret ? '' : valueToDraft(setting.override_value ?? setting.effective_value, setting.value_type),
  }
}

function valueToDraft(value: unknown, type: GlobalSettingValueType) {
  if (type === 'boolean') return value === true ? 'true' : 'false'
  if (type === 'string_list') {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string').join('\n') : ''
  }
  if (type === 'json') return JSON.stringify(value ?? null, null, 2)
  if (value === null || value === undefined) return ''
  return String(value)
}

function parseDraftValue(type: GlobalSettingValueType, value: string) {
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

function formatSettingValue(value: unknown, setting: GlobalSetting) {
  if (setting.secret) {
    return setting.configured ? 'Configured' : 'Not configured'
  }
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '[]'
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function formatCompactSettingValue(value: unknown, setting: GlobalSetting) {
  const formatted = formatSettingValue(value, setting)
  return formatted.length > 72 ? `${formatted.slice(0, 69)}...` : formatted
}
