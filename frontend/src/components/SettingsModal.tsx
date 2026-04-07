import {
  Check,
  ChevronRight,
  Key,
  Loader2,
  Palette,
  Send,
  ShieldCheck,
  User,
  X,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { TelegramSettingsResponse } from '../lib/api'
import { api } from '../lib/api'
import { THEMES } from '../lib/themes'
import { useAuthStore } from '../store/authStore'
import { useThemeStore } from '../store/themeStore'
import Button from './ui/Button'
import Input from './ui/Input'
import Select from './ui/Select'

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

export type SettingsTab = 'account' | 'llm' | 'telegram' | 'appearance'

const TABS: { id: SettingsTab; label: string; icon: typeof Key }[] = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'llm', label: 'LLM', icon: Key },
  { id: 'telegram', label: 'Telegram', icon: Send },
  { id: 'appearance', label: 'Appearance', icon: Palette },
]

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
        {children}
      </span>
      <div className="h-px flex-1 bg-border/50" />
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-5">
      <label className="mb-1.5 block text-xs font-medium text-foreground">{label}</label>
      {children}
    </div>
  )
}

function StatusPill({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean
  activeLabel: string
  inactiveLabel: string
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${
        active
          ? 'border-[hsl(var(--tv-green)/0.25)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.46)] text-muted-foreground'
      }`}
    >
      {active ? activeLabel : inactiveLabel}
    </span>
  )
}

function AccountTab() {
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)

  return (
    <div>
      <SectionTitle>Profile</SectionTitle>
      <Field label="Email">
        <Input
          disabled
          value={user?.email ?? '-'}
          variant="surface"
          className="text-muted-foreground"
        />
      </Field>
      <Field label="Display name">
        <Input
          disabled
          value={user?.displayName ?? '-'}
          variant="surface"
          className="text-muted-foreground"
        />
      </Field>
      <div className="mt-2">
        <SectionTitle>Session</SectionTitle>
        <Button type="button" variant="danger" size="md" onClick={logout}>
          Sign out
        </Button>
      </div>
    </div>
  )
}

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

  useEffect(() => {
    api
      .getAiSettings()
      .then((settings) => {
        setToken(settings.openrouter_token ?? '')
        const raw = settings.selected_model
        const isValid = raw ? /^[\w.-]+\/[\w.\-:]+$/.test(raw) : false
        setModel(isValid ? raw! : DEFAULT_MODEL_ID)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false

    const loadModels = async () => {
      setModelsLoading(true)
      setModelsError(null)
      try {
        const response = await api.listAiModels()
        if (cancelled) return
        const sorted = (response.data ?? []).sort((a: OrModel, b: OrModel) =>
          (a.name ?? a.id).localeCompare(b.name ?? b.id)
        )
        setModels(sorted)
      } catch {
        if (!cancelled) setModelsError('Failed to load models')
      } finally {
        if (!cancelled) setModelsLoading(false)
      }
    }

    void loadModels()

    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      await api.updateAiSettings({ openrouter_token: token, selected_model: model })
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const selectedModel = models.find((item) => item.id === model)

  return (
    <div>
      <SectionTitle>OpenRouter</SectionTitle>

      <Field label="API Key">
        <div className="relative">
          <Key
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60"
          />
          <Input
            type={showToken ? 'text' : 'password'}
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="sk-or-v1-..."
            className="py-2.5 pl-9 pr-20 font-mono placeholder:font-sans"
          />
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setShowToken((current) => !current)}
            className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px]"
          >
            {showToken ? 'Hide' : 'Show'}
          </Button>
        </div>
      </Field>

      <Field label="Default model">
        <div className="space-y-2">
          <Select
            value={model}
            onChange={(event) => setModel(event.target.value)}
            searchable
            searchPlaceholder="Search models..."
            disabled={modelsLoading && models.length === 0}
          >
            {models.length === 0 ? (
              <option value={model}>{model}</option>
            ) : (
              models.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name ? `${item.name} · ${item.id}` : item.id}
                </option>
              ))
            )}
          </Select>
          {modelsLoading ? (
            <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 size={13} className="animate-spin" />
              Loading models...
            </div>
          ) : null}
          {modelsError ? <p className="text-xs text-[hsl(var(--tv-red))]">{modelsError}</p> : null}
          {selectedModel ? (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.38)] px-3 py-2 text-xs text-muted-foreground">
              <div className="font-medium text-foreground">
                {selectedModel.name ?? selectedModel.id}
              </div>
              <div className="mt-1 font-mono text-[11px]">{selectedModel.id}</div>
              {selectedModel.context_length ? (
                <div className="mt-1">
                  {(selectedModel.context_length / 1000).toFixed(0)}k context
                </div>
              ) : null}
              {selectedModel.pricing ? (
                <div className="mt-1">
                  in {formatPrice(selectedModel.pricing.prompt)} / out{' '}
                  {formatPrice(selectedModel.pricing.completion)}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Field>

      {error ? (
        <p className="mb-3 rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
          {error}
        </p>
      ) : null}

      <Button
        type="button"
        onClick={() => void handleSave()}
        disabled={saving}
        variant="primary"
        size="md"
      >
        {saving ? 'Saving...' : saved ? 'Saved' : 'Save changes'}
      </Button>
    </div>
  )
}

function TelegramTab() {
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [settings, setSettings] = useState<TelegramSettingsResponse | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getTelegramSettings()
      .then((response) => {
        if (cancelled) return
        setSettings(response)
        setToken(response.bot_token ?? '')
      })
      .catch(() => {
        if (!cancelled) setError('Failed to load Telegram settings')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const response = await api.updateTelegramSettings({ bot_token: token })
      setSettings(response)
      setToken(response.bot_token ?? '')
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2200)
    } catch {
      setError('Failed to save Telegram settings')
    } finally {
      setSaving(false)
    }
  }

  const personalReady = settings?.personal_bot_configured ?? false
  const fallbackReady = settings?.default_bot_available ?? false
  const deliveryReady = settings?.delivery_available ?? false

  return (
    <div className="space-y-6">
      <section className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.26),hsl(var(--surface)/0.9))] p-4 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.03)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <div className="text-sm font-semibold text-foreground">Telegram delivery</div>
            <div className="mt-1 text-sm leading-6 text-muted-foreground">
              Configure a personal bot token for notification delivery. Chat ID and event routing
              stay inside the notifications panel.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill
              active={deliveryReady}
              activeLabel="Delivery ready"
              inactiveLabel="Delivery offline"
            />
            <StatusPill
              active={personalReady}
              activeLabel="Personal bot"
              inactiveLabel="No personal bot"
            />
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck size={15} className="text-primary" />
              Personal bot
            </div>
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              Use your own BotFather token for private delivery and independent Telegram routing.
            </div>
            <div className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {personalReady ? 'Configured' : 'Not configured'}
            </div>
          </div>

          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Send size={15} className="text-primary" />
              Workspace fallback
            </div>
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              If no personal token is set, Pine can still use the workspace default bot when the
              server provides one.
            </div>
            <div className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {fallbackReady ? 'Available' : 'Unavailable'}
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
        <SectionTitle>Bot Token</SectionTitle>

        <Field label="Telegram bot token">
          <div className="relative">
            <Send
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60"
            />
            <Input
              type={showToken ? 'text' : 'password'}
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="123456789:AA..."
              className="py-2.5 pl-9 pr-20 font-mono placeholder:font-sans"
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setShowToken((current) => !current)}
              className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[11px]"
            >
              {showToken ? 'Hide' : 'Show'}
            </Button>
          </div>
          <div className="mt-2 text-xs leading-5 text-muted-foreground">
            Create a bot in BotFather, paste the token here, then configure `chat_id` inside the
            notifications panel.
          </div>
        </Field>

        {error ? (
          <p className="mb-3 rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            variant="primary"
            size="md"
          >
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save token'}
          </Button>
          <div className="text-xs text-muted-foreground">
            Empty value removes the personal token and falls back to the workspace bot if available.
          </div>
        </div>
      </section>
    </div>
  )
}

function AppearanceTab() {
  const { themeId, setTheme } = useThemeStore((state) => ({
    themeId: state.themeId,
    setTheme: state.setTheme,
  }))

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
              className={`flex items-center justify-between rounded-[14px] border px-4 py-3 text-sm font-medium transition-all ${
                isActive
                  ? 'border-primary/40 bg-[hsl(var(--primary)/0.1)] text-primary'
                  : 'border-border/50 bg-[hsl(var(--surface-soft)/0.4)] text-foreground hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.7)]'
              }`}
            >
              <span>{theme.label}</span>
              {isActive ? <Check size={14} className="text-primary" /> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export default function SettingsModal({
  onClose,
  initialTab = 'llm',
}: {
  onClose: () => void
  initialTab?: SettingsTab
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)

  useEffect(() => {
    setActiveTab(initialTab)
  }, [initialTab])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-6 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="shell-panel flex h-[620px] w-full max-w-3xl overflow-hidden rounded-[24px] shadow-[0_26px_64px_hsl(var(--shadow)/0.3)]">
        <div className="flex w-56 flex-shrink-0 flex-col border-r border-border/40 bg-[hsl(var(--surface-soft)/0.4)] p-4">
          <div className="mb-6">
            <h2 className="text-base font-semibold text-foreground">Settings</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Workspace preferences, integrations and delivery.
            </p>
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
                  className={`flex w-full items-center gap-3 rounded-[14px] px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'border border-primary/20 bg-[linear-gradient(135deg,hsl(var(--primary)/0.15),hsl(var(--tv-blue)/0.1))] text-foreground'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.6)] hover:text-foreground'
                  }`}
                >
                  <Icon size={15} />
                  <span>{tab.label}</span>
                  {isActive ? (
                    <ChevronRight size={13} className="ml-auto text-primary/60" />
                  ) : null}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-border/40 px-6 py-4">
            <h3 className="text-sm font-semibold text-foreground">
              {TABS.find((tab) => tab.id === activeTab)?.label}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[14px] p-1.5 text-muted-foreground transition hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            {activeTab === 'account' ? <AccountTab /> : null}
            {activeTab === 'llm' ? <LlmTab /> : null}
            {activeTab === 'telegram' ? <TelegramTab /> : null}
            {activeTab === 'appearance' ? <AppearanceTab /> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
