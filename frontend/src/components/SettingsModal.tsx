import { Key, User, Palette, X, ChevronRight, Search, Loader, Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { useAuthStore } from '../store/authStore'
import { useThemeStore } from '../store/themeStore'
import { THEMES } from '../lib/themes'

const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'

interface OrModel {
  id: string
  name: string
  description?: string
  context_length?: number
  pricing?: {
    prompt?: string
    completion?: string
  }
}

function formatPrice(usdPerToken: string | undefined): string {
  const n = parseFloat(usdPerToken ?? '')
  if (!isFinite(n) || n === 0) return 'free'
  const perM = n * 1_000_000
  return `$${perM < 0.01 ? perM.toPrecision(2) : perM.toFixed(2)}/M`
}

type Tab = 'account' | 'llm' | 'appearance'

const TABS: { id: Tab; label: string; icon: typeof Key }[] = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'llm', label: 'LLM', icon: Key },
  { id: 'appearance', label: 'Appearance', icon: Palette },
]

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {children}
      </span>
      <div className="flex-1 h-px bg-border/50" />
    </div>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="mb-5">
      <label className="mb-1.5 block text-xs font-medium text-foreground">{label}</label>
      {children}
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

// ─── Tab: Account ─────────────────────────────────────────────────────────────

function AccountTab() {
  const user = useAuthStore((s) => s.user)
  const logout = useAuthStore((s) => s.logout)

  return (
    <div>
      <SectionTitle>Profile</SectionTitle>
      <Field label="Email">
        <input
          disabled
          value={user?.email ?? '—'}
          className="w-full rounded-xl border border-border/50 bg-[hsl(var(--surface-soft)/0.3)] px-3 py-2.5 text-sm text-muted-foreground"
        />
      </Field>
      <Field label="Display name">
        <input
          disabled
          value={user?.displayName ?? '—'}
          className="w-full rounded-xl border border-border/50 bg-[hsl(var(--surface-soft)/0.3)] px-3 py-2.5 text-sm text-muted-foreground"
        />
      </Field>
      <div className="mt-2">
        <SectionTitle>Session</SectionTitle>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-2 rounded-xl border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-2 text-sm font-medium text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.15)]"
        >
          Sign out
        </button>
      </div>
    </div>
  )
}

// ─── Tab: LLM ────────────────────────────────────────────────────────────────

function LlmTab() {
  const [token, setToken] = useState('')
  const [model, setModel] = useState(DEFAULT_MODEL_ID)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [models, setModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    api.getAiSettings()
      .then((s) => {
        setToken(s.openrouter_token ?? '')
        const raw = s.selected_model
        const isValid = raw ? /^[\w.-]+\/[\w.\-:]+$/.test(raw) : false
        setModel(isValid ? raw! : DEFAULT_MODEL_ID)
      })
      .catch(() => {})
  }, [])

  const loadModels = async () => {
    if (models.length > 0) return
    setModelsLoading(true)
    setModelsError(null)
    try {
      const res = await api.listAiModels()
      const sorted = (res.data ?? []).sort((a: OrModel, b: OrModel) =>
        (a.name ?? a.id).localeCompare(b.name ?? b.id)
      )
      setModels(sorted)
    } catch {
      setModelsError('Failed to load models')
    } finally {
      setModelsLoading(false)
    }
  }

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    if (dropdownOpen) document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [dropdownOpen])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      await api.updateAiSettings({ openrouter_token: token, selected_model: model })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const selectedModel = models.find((m) => m.id === model)
  const filteredModels = models.filter((m) =>
    (m.name ?? m.id).toLowerCase().includes(search.toLowerCase()) ||
    m.id.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <SectionTitle>OpenRouter</SectionTitle>

      <Field
        label="API Key"
        hint="Your key is stored securely on the server and never exposed to the browser. Get one at openrouter.ai/keys"
      >
        <div className="relative">
          <Key size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
          <input
            type={showToken ? 'text' : 'password'}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="sk-or-v1-..."
            className="w-full rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] py-2.5 pl-9 pr-20 text-sm font-mono text-foreground placeholder:text-muted-foreground/60 placeholder:font-sans focus:border-primary/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowToken((v) => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground hover:text-foreground"
          >
            {showToken ? 'Hide' : 'Show'}
          </button>
        </div>
      </Field>

      <Field label="Default model" hint="Used when opening a new AI chat. You can change it per-conversation in the chat input.">
        <div ref={dropdownRef} className="relative">
          {/* Trigger */}
          <button
            type="button"
            onClick={() => { setDropdownOpen((v) => !v); void loadModels() }}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] px-3 py-2.5 text-left text-sm focus:border-primary/50 focus:outline-none"
          >
            <span className="min-w-0 flex-1 truncate text-foreground">
              {selectedModel?.name ?? model}
            </span>
            {selectedModel?.pricing && (
              <span className="flex-shrink-0 font-mono text-[11px] text-muted-foreground">
                in {formatPrice(selectedModel.pricing.prompt)} / out {formatPrice(selectedModel.pricing.completion)}
              </span>
            )}
            <ChevronRight size={13} className={`flex-shrink-0 text-muted-foreground transition-transform ${dropdownOpen ? 'rotate-90' : ''}`} />
          </button>

          {/* Dropdown */}
          {dropdownOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 overflow-hidden rounded-2xl border border-border/70 bg-[hsl(var(--surface)/0.98)] shadow-[0_16px_40px_hsl(var(--shadow)/0.3)] backdrop-blur-xl">
              {/* Search */}
              <div className="relative border-b border-border/40 px-3 py-2">
                <Search size={13} className="absolute left-5 top-1/2 -translate-y-1/2 text-muted-foreground/60" />
                <input
                  autoFocus
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search models…"
                  className="w-full rounded-lg bg-transparent py-1 pl-6 pr-2 text-xs text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                />
              </div>

              {/* List */}
              <div className="max-h-64 overflow-y-auto">
                {modelsLoading && (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                    <Loader size={13} className="animate-spin" />
                    Loading models…
                  </div>
                )}
                {modelsError && (
                  <p className="px-4 py-3 text-xs text-[hsl(var(--tv-red))]">{modelsError}</p>
                )}
                {!modelsLoading && filteredModels.length === 0 && !modelsError && (
                  <p className="px-4 py-3 text-xs text-muted-foreground">No models found</p>
                )}
                {filteredModels.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => { setModel(m.id); setDropdownOpen(false); setSearch('') }}
                    className={`flex w-full items-start gap-3 px-4 py-2.5 text-left transition hover:bg-[hsl(var(--surface-soft)/0.6)] ${
                      m.id === model ? 'bg-primary/8 text-primary' : 'text-foreground'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="truncate text-xs font-medium">{m.name ?? m.id}</span>
                        {m.context_length && (
                          <span className="flex-shrink-0 text-[10px] text-muted-foreground">
                            {(m.context_length / 1000).toFixed(0)}k ctx
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-muted-foreground/70">
                        {m.id}
                      </div>
                    </div>
                    {m.pricing && (
                      <div className="flex-shrink-0 text-right font-mono text-[10px] text-muted-foreground">
                        <div>in {formatPrice(m.pricing.prompt)}</div>
                        <div>out {formatPrice(m.pricing.completion)}</div>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </Field>

      {error && (
        <p className="mb-3 rounded-xl border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
          {error}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={saving}
        className="inline-flex items-center gap-2 rounded-xl bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-[0_8px_20px_hsl(var(--shadow)/0.2)] transition hover:opacity-90 disabled:opacity-60"
      >
        {saving ? 'Saving…' : saved ? '✓ Saved' : 'Save changes'}
      </button>
    </div>
  )
}

// ─── Tab: Appearance ─────────────────────────────────────────────────────────

function AppearanceTab() {
  const { themeId, setTheme } = useThemeStore((s) => ({ themeId: s.themeId, setTheme: s.setTheme }))

  return (
    <div>
      <SectionTitle>Theme</SectionTitle>
      <div className="grid grid-cols-1 gap-2">
        {THEMES.map((theme) => {
          const isActive = themeId === theme.id
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => setTheme(theme.id)}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium transition-all ${
                isActive
                  ? 'border-primary/40 bg-[hsl(var(--primary)/0.1)] text-primary'
                  : 'border-border/50 bg-[hsl(var(--surface-soft)/0.4)] text-foreground hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.7)]'
              }`}
            >
              <span>{theme.label}</span>
              {isActive && <Check size={14} className="text-primary" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ─── Main modal ───────────────────────────────────────────────────────────────

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<Tab>('llm')

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="shell-panel flex w-full max-w-2xl overflow-hidden rounded-[28px] shadow-[0_32px_80px_hsl(var(--shadow)/0.35)]" style={{ height: '540px' }}>
        {/* Sidebar */}
        <div className="flex w-52 flex-shrink-0 flex-col border-r border-border/40 bg-[hsl(var(--surface-soft)/0.4)] p-4">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-foreground">Settings</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">User preferences</p>
          </div>
          <nav className="space-y-1">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-[linear-gradient(135deg,hsl(var(--primary)/0.15),hsl(var(--tv-blue)/0.1))] text-foreground border border-primary/20'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                  {isActive && <ChevronRight size={13} className="ml-auto text-primary/60" />}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-border/40 px-6 py-4">
            <h3 className="text-sm font-semibold text-foreground">
              {TABS.find((t) => t.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-muted-foreground transition hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === 'account' && <AccountTab />}
            {activeTab === 'llm' && <LlmTab />}
            {activeTab === 'appearance' && <AppearanceTab />}
          </div>
        </div>
      </div>
    </div>
  )
}
