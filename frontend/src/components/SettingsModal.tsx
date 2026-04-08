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
import { cn } from '../lib/cn'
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

const TABS: { id: SettingsTab; label: string; description: string; icon: typeof Key }[] = [
  { id: 'account', label: 'Account', description: 'Identity and active workspace session', icon: User },
  { id: 'llm', label: 'LLM', description: 'Model routing and API credentials', icon: Key },
  { id: 'telegram', label: 'Telegram', description: 'Bot token and delivery source', icon: Send },
  { id: 'appearance', label: 'Appearance', description: 'Theme and visual workspace mode', icon: Palette },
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
    <div className="space-y-2.5">
      <label className="block text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </label>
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

function SettingsCard({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        'rounded-[20px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.2),hsl(var(--surface)/0.96))] p-5 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]',
        className
      )}
    >
      {children}
    </section>
  )
}

function SettingsHero({
  eyebrow,
  title,
  description,
  aside,
  className,
}: {
  eyebrow: string
  title: string
  description: ReactNode
  aside?: ReactNode
  className?: string
}) {
  return (
    <SettingsCard
      className={cn(
        'bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.38),hsl(var(--surface)/0.98))]',
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/78">
            {eyebrow}
          </div>
          <div className="mt-2 text-lg font-semibold text-foreground">{title}</div>
          <div className="mt-2 text-sm leading-6 text-muted-foreground">{description}</div>
        </div>
        {aside ? <div className="flex flex-wrap gap-2">{aside}</div> : null}
      </div>
    </SettingsCard>
  )
}

function SettingsActionBar({
  note,
  children,
  className,
}: {
  note?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] px-4 py-3',
        className
      )}
    >
      <div className="min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
        {note ?? '\u00A0'}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  )
}

function AccountTab() {
  const user = useAuthStore((state) => state.user)
  const logout = useAuthStore((state) => state.logout)
  const displayName = user?.displayName ?? 'Workspace user'
  const email = user?.email ?? '-'
  const identitySeed = displayName.trim() || email.trim() || 'U'
  const identityMark = identitySeed.charAt(0).toUpperCase()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Profile"
        title={displayName}
        description="Account details are currently read-only in the terminal. Session controls stay here so credentials and sign-out behavior remain easy to find."
        aside={<StatusPill active activeLabel="Signed in" inactiveLabel="Offline" />}
      />

      <SettingsCard className="bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.98))]">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] border border-primary/18 bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--tv-blue)/0.12))] text-lg font-semibold text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.06)]">
            {identityMark}
          </div>
          <div className="min-w-0 flex-1">
            <SectionTitle>Profile</SectionTitle>
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Email">
                <Input disabled value={email} variant="surface" className="text-muted-foreground" />
              </Field>
              <Field label="Display name">
                <Input
                  disabled
                  value={displayName}
                  variant="surface"
                  className="text-muted-foreground"
                />
              </Field>
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard>
        <SectionTitle>Session</SectionTitle>
        <div className="text-sm leading-6 text-muted-foreground">
          Use sign out when you want to disconnect this workspace session from the current account.
        </div>
        <SettingsActionBar note="Signing out closes the current session and returns you to the authentication screen.">
          <Button
            type="button"
            variant="danger"
            size="md"
            onClick={logout}
            className="min-w-[144px] justify-center"
          >
            Sign out
          </Button>
        </SettingsActionBar>
      </SettingsCard>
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
  const hasToken = token.trim().length > 0
  const catalogReady = models.length > 0 && !modelsLoading

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Model routing"
        title="OpenRouter configuration"
        description="Choose the default model for AI workflows and keep your OpenRouter token local to this workspace."
        aside={
          <>
            <StatusPill active={hasToken} activeLabel="API key set" inactiveLabel="No API key" />
            <StatusPill
              active={catalogReady}
              activeLabel="Catalog ready"
              inactiveLabel="Catalog loading"
            />
          </>
        }
      />

      <SettingsCard>
        <SectionTitle>OpenRouter</SectionTitle>
        <div className="space-y-4">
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
                className="py-2.5 pl-9 pr-24 font-mono placeholder:font-sans"
              />
              <Button
                type="button"
                variant="subtle"
                size="xs"
                onClick={() => setShowToken((current) => !current)}
                className="absolute right-2 top-1/2 min-w-[66px] -translate-y-1/2 justify-center rounded-[10px] px-3"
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
                      {item.name ? `${item.name} В· ${item.id}` : item.id}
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
                <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-4 py-3 text-xs text-muted-foreground">
                  <div className="font-medium text-foreground">
                    {selectedModel.name ?? selectedModel.id}
                  </div>
                  <div className="mt-1 font-mono text-[11px]">{selectedModel.id}</div>
                  {selectedModel.context_length ? (
                    <div className="mt-2">
                      {(selectedModel.context_length / 1000).toFixed(0)}k context window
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
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}
        </div>

        <SettingsActionBar
          note={
            saved
              ? 'LLM settings saved. AI chat and tool calls will use the updated configuration.'
              : 'These settings apply to the AI workspace and model picker in this terminal.'
          }
        >
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            variant="primary"
            size="md"
            className="min-w-[154px] justify-center"
          >
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save changes'}
          </Button>
        </SettingsActionBar>
      </SettingsCard>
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
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Notifications"
        title="Telegram delivery"
        description="Configure a personal bot token for notification delivery. Chat ID and event routing remain in the notifications panel."
        aside={
          <>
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
          </>
        }
      />

      <SettingsCard className="bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.26),hsl(var(--surface)/0.9))]">
        <div className="grid gap-3 md:grid-cols-2">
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
      </SettingsCard>

      <SettingsCard className="bg-[hsl(var(--surface-soft)/0.18)]">
        <SectionTitle>Bot Token</SectionTitle>
        <div className="space-y-4">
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
                className="py-2.5 pl-9 pr-24 font-mono placeholder:font-sans"
              />
              <Button
                type="button"
                variant="subtle"
                size="xs"
                onClick={() => setShowToken((current) => !current)}
                className="absolute right-2 top-1/2 min-w-[66px] -translate-y-1/2 justify-center rounded-[10px] px-3"
              >
                {showToken ? 'Hide' : 'Show'}
              </Button>
            </div>
            <div className="text-xs leading-5 text-muted-foreground">
              Create a bot in BotFather, paste the token here, then configure `chat_id` inside the
              notifications panel.
            </div>
          </Field>

          {error ? (
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}
        </div>

        <SettingsActionBar note="Empty value removes the personal token and falls back to the workspace bot when one is available.">
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            variant="primary"
            size="md"
            className="min-w-[144px] justify-center"
          >
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save token'}
          </Button>
        </SettingsActionBar>
      </SettingsCard>
    </div>
  )
}

function AppearanceTab() {
  const { themeId, setTheme } = useThemeStore((state) => ({
    themeId: state.themeId,
    setTheme: state.setTheme,
  }))

  const themeMeta: Record<string, { description: string; swatches: string[] }> = {
    'dark-pro': {
      description: 'Low-glare dark workspace tuned for charts and dense information.',
      swatches: ['bg-slate-950', 'bg-sky-500', 'bg-emerald-400'],
    },
    'light-pro': {
      description: 'Bright neutral surfaces for day sessions and documentation-heavy work.',
      swatches: ['bg-white', 'bg-slate-300', 'bg-sky-600'],
    },
    contrast: {
      description: 'High-contrast mode with sharper edges and stronger highlight separation.',
      swatches: ['bg-zinc-950', 'bg-yellow-400', 'bg-white'],
    },
  }

  const activeTheme = THEMES.find((theme) => theme.id === themeId)

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Visual mode"
        title={activeTheme?.label ?? 'Theme'}
        description="Themes apply instantly across the workspace, including panels, charts and overlays."
        aside={<StatusPill active activeLabel="Live preview" inactiveLabel="Static" />}
      />

      <SettingsCard>
        <SectionTitle>Theme</SectionTitle>
        <div className="grid grid-cols-1 gap-3">
          {THEMES.map((theme) => {
            const isActive = themeId === theme.id
            const meta = themeMeta[theme.id]
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setTheme(theme.id)}
                className={cn(
                  'flex w-full items-center gap-4 rounded-[18px] border px-4 py-4 text-left transition-all',
                  isActive
                    ? 'border-primary/30 bg-[linear-gradient(135deg,hsl(var(--primary)/0.14),hsl(var(--tv-blue)/0.08))] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.05)]'
                    : 'border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-foreground hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.46)]'
                )}
              >
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  <div className="mt-0.5 flex gap-2">
                    {meta?.swatches.map((swatchClass) => (
                      <span
                        key={`${theme.id}-${swatchClass}`}
                        className={cn(
                          'h-3 w-3 rounded-full border border-white/10 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.18)]',
                          swatchClass
                        )}
                      />
                    ))}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-foreground">{theme.label}</div>
                    <div className="mt-1 text-xs leading-5 text-muted-foreground">
                      {meta?.description}
                    </div>
                  </div>
                </div>
                {isActive ? <Check size={16} className="shrink-0 text-primary" /> : null}
              </button>
            )
          })}
        </div>

        <SettingsActionBar note="Theme changes apply immediately. No extra save step is required." />
      </SettingsCard>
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

  const activeTabMeta = TABS.find((tab) => tab.id === activeTab)

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="shell-panel flex h-[680px] max-h-[88vh] w-full max-w-[1040px] overflow-hidden rounded-[28px] shadow-[0_30px_90px_hsl(var(--shadow)/0.34)]">
        <aside className="flex w-[280px] flex-shrink-0 flex-col border-r border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.36),hsl(var(--surface)/0.98))] p-5">
          <div className="mb-6 rounded-[20px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] px-4 py-4 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
            <h2 className="text-lg font-semibold text-foreground">Settings</h2>
            <p className="mt-2 text-xs leading-5 text-muted-foreground">
              Workspace preferences, integrations and delivery.
            </p>
          </div>

          <nav className="space-y-2">
            {TABS.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-[18px] border px-3.5 py-3 text-left transition-all',
                    isActive
                      ? 'border-primary/24 bg-[linear-gradient(135deg,hsl(var(--primary)/0.15),hsl(var(--tv-blue)/0.09))] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                      : 'border-transparent text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.46)] hover:text-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] border',
                      isActive
                        ? 'border-primary/18 bg-[hsl(var(--primary)/0.12)] text-primary'
                        : 'border-border/60 bg-[hsl(var(--surface-soft)/0.26)] text-muted-foreground'
                    )}
                  >
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">{tab.label}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {tab.description}
                    </span>
                  </span>
                  {isActive ? (
                    <ChevronRight size={15} className="ml-auto shrink-0 text-primary/70" />
                  ) : null}
                </button>
              )
            })}
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-start justify-between gap-4 border-b border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.14),transparent)] px-7 py-5">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-primary/70">
                Preferences
              </div>
              <h3 className="mt-2 text-xl font-semibold text-foreground">
                {activeTabMeta?.label}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {activeTabMeta?.description}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[14px] border border-transparent p-2 text-muted-foreground transition hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.7)] hover:text-foreground"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-7 py-6">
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
