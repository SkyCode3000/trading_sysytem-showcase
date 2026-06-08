import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import type { GlobalSetting } from '../../../lib/apiTypes'
import { EmptyBlock, LoadingBlock, StatusBanner } from './AdminPrimitives'
import GlobalSettingRow from './GlobalSettingRow'
import GlobalSettingsCategorySidebar from './GlobalSettingsCategorySidebar'
import GlobalSettingsToolbar from './GlobalSettingsToolbar'
import {
  buildCategoryCounts,
  buildDrafts,
  draftForSetting,
  formatCategoryLabel,
  groupSettingsByCategory,
  isEssentialSetting,
  parseDraftValue,
  settingMatchesQuery,
  settingMatchesScope,
  type DraftState,
  type SettingsScope,
} from './globalSettingsModel'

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
      <GlobalSettingsToolbar
        loading={loading}
        query={query}
        scope={scope}
        scopeCounts={scopeCounts}
        onQueryChange={setQuery}
        onReload={() => void loadSettings()}
        onScopeChange={setScope}
      />

      {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
      {feedback ? (
        <StatusBanner tone="success" message={feedback} onClose={() => setFeedback(null)} />
      ) : null}

      <div className="grid gap-3 p-3 lg:grid-cols-[220px_minmax(0,1fr)]">
        {!loading && matched.length > 0 ? (
          <GlobalSettingsCategorySidebar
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
                    <GlobalSettingRow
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
