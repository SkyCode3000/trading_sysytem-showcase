import { AlertTriangle, RefreshCw, RotateCcw, Save, Search, ShieldAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type { GlobalSetting, GlobalSettingValueType } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { EmptyBlock, LoadingBlock, RiskPill } from './AdminPrimitives'

type DraftState = Record<string, { note: string; value: string }>

export default function GlobalSettingsPanel({ canManage }: { canManage: boolean }) {
  const [settings, setSettings] = useState<GlobalSetting[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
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

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(settings.map((item) => item.category))).sort()],
    [settings],
  )
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    return settings.filter((item) => {
      if (category !== 'all' && item.category !== category) return false
      if (!normalized) return true
      return [
        item.key,
        item.label,
        item.description,
        item.category,
        item.env_vars.join(' '),
        item.source_file,
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalized)
    })
  }, [category, query, settings])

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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-72 max-w-full">
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search settings"
              className="pl-8"
              aria-label="Search global settings"
            />
          </div>
          <div className="w-48">
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              aria-label="Filter setting category"
            >
              {categories.map((item) => (
                <option key={item} value={item}>
                  {item === 'all' ? 'All categories' : item}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void loadSettings()} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
          Reload
        </Button>
      </div>

      {error ? (
        <div className="border-b border-border/60 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : null}
      {feedback ? (
        <div className="border-b border-border/60 px-4 py-3 text-sm text-primary">{feedback}</div>
      ) : null}

      <div className="border-b border-border/60 p-4">
        <div className="flex flex-wrap gap-2">
          <SettingMetric label="Total" value={settings.length} />
          <SettingMetric label="Overrides" value={settings.filter((item) => item.source === 'override').length} />
          <SettingMetric label="Secrets" value={settings.filter((item) => item.secret).length} />
          <SettingMetric
            label="Restart"
            value={settings.filter((item) => item.restart_required).length}
          />
        </div>
      </div>

      <div className="space-y-3 p-4">
        {loading ? (
          <LoadingBlock label="Loading global settings" />
        ) : filtered.length === 0 ? (
          <EmptyBlock label="No settings match the filter" />
        ) : (
          filtered.map((setting) => (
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
          ))
        )}
      </div>
    </section>
  )
}

function SettingMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-3 py-2">
      <div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-lg font-semibold text-foreground">{value}</div>
    </div>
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
  const changed = draft.value !== draftForSetting(setting).value || draft.note !== (setting.note ?? '')
  const editable = canManage && setting.editable

  return (
    <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-foreground">{setting.label}</span>
            <SourcePill source={setting.source} />
            {setting.restart_required ? <RiskPill risk="medium" /> : null}
            {setting.secret ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <ShieldAlert size={11} />
                secret
              </span>
            ) : null}
          </div>
          <div className="mt-1 break-all text-xs text-muted-foreground">{setting.key}</div>
          <p className="mt-2 max-w-3xl text-xs leading-5 text-muted-foreground">{setting.description}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
            <span>Type: {setting.value_type}</span>
            <span>Source: {setting.source_file}</span>
            {setting.env_vars.length > 0 ? <span>Env: {setting.env_vars.join(', ')}</span> : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={onReset}
            disabled={!editable || setting.source !== 'override' || saving}
          >
            <RotateCcw size={14} />
            Reset
          </Button>
          <Button variant="primary" size="sm" onClick={onSave} disabled={!editable || !changed || saving}>
            <Save size={14} />
            Save
          </Button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(260px,1fr)_minmax(220px,0.7fr)]">
        <SettingEditor
          disabled={!editable || saving}
          setting={setting}
          value={draft.value}
          onChange={(value) => onDraftChange({ value })}
        />
        <div className="space-y-2">
          <InfoLine label="Effective" value={formatSettingValue(setting.effective_value, setting)} />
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

      <div className="mt-3">
        <Input
          value={draft.note}
          onChange={(event) => onDraftChange({ note: event.target.value })}
          placeholder="Change note"
          disabled={!editable || saving}
          aria-label={`Change note for ${setting.label}`}
        />
      </div>
    </div>
  )
}

function SettingEditor({
  disabled,
  onChange,
  setting,
  value,
}: {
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
          'min-h-28 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60',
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
