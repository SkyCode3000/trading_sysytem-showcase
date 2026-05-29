import { Bot, Eye, EyeOff, KeyRound, Save, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import OpenRouterModelSelect from '../../settings/OpenRouterModelSelect'
import { DEFAULT_MODEL_ID, type OrModel } from '../../settings/settingsModalConfig'
import { Field, InfoBlock, LoadingBlock, SectionTitle } from './AdminPrimitives'

export default function AdminIntegrationsPanel({
  canManageAi,
  canManageTelegram,
}: {
  canManageAi: boolean
  canManageTelegram: boolean
}) {
  const [loading, setLoading] = useState(true)
  const [savingAi, setSavingAi] = useState(false)
  const [savingTelegram, setSavingTelegram] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [projectTokenConfigured, setProjectTokenConfigured] = useState(false)
  const [projectTokenSource, setProjectTokenSource] = useState('default')
  const [projectToken, setProjectToken] = useState('')
  const [projectModel, setProjectModel] = useState(DEFAULT_MODEL_ID)
  const [projectModelSource, setProjectModelSource] = useState('default')
  const [telegramTokenConfigured, setTelegramTokenConfigured] = useState(false)
  const [telegramTokenSource, setTelegramTokenSource] = useState('default')
  const [telegramToken, setTelegramToken] = useState('')
  const [showSecrets, setShowSecrets] = useState(false)
  const [models, setModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        const [aiSettings, telegramSettings] = await Promise.all([
          api.getAdminAiSettings(),
          api.getAdminTelegramSettings(),
        ])
        if (cancelled) return
        setProjectTokenConfigured(aiSettings.project_openrouter_token_configured)
        setProjectTokenSource(aiSettings.project_openrouter_token_source)
        setProjectModel(aiSettings.selected_model || DEFAULT_MODEL_ID)
        setProjectModelSource(aiSettings.selected_model_source)
        setTelegramTokenConfigured(telegramSettings.workspace_bot_configured)
        setTelegramTokenSource(telegramSettings.workspace_bot_source)
      } catch (nextError) {
        if (!cancelled) {
          setError(nextError instanceof Error ? nextError.message : 'Failed to load integration settings')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadModels = async () => {
      setModelsLoading(true)
      setModelsError(null)
      try {
        const response = await api.listAiModels()
        if (cancelled) return
        setModels(
          (response.data ?? []).sort((left: OrModel, right: OrModel) =>
            (left.name ?? left.id).localeCompare(right.name ?? right.id),
          ),
        )
      } catch (nextError) {
        if (!cancelled) {
          setModelsError(nextError instanceof Error ? nextError.message : 'Failed to load models')
        }
      } finally {
        if (!cancelled) setModelsLoading(false)
      }
    }
    void loadModels()
    return () => {
      cancelled = true
    }
  }, [])

  const aiStatus = useMemo(
    () => (projectTokenConfigured ? `Token configured from ${projectTokenSource}` : 'Token not configured'),
    [projectTokenConfigured, projectTokenSource],
  )
  const telegramStatus = useMemo(
    () => (telegramTokenConfigured ? `Bot token configured from ${telegramTokenSource}` : 'Bot token not configured'),
    [telegramTokenConfigured, telegramTokenSource],
  )

  const saveAi = async () => {
    setSavingAi(true)
    setError(null)
    setMessage(null)
    try {
      const response = await api.updateAdminAiSettings({
        selected_model: projectModel,
        ...(projectToken.trim() ? { openrouter_token: projectToken.trim() } : {}),
      })
      setProjectToken('')
      setProjectTokenConfigured(response.project_openrouter_token_configured)
      setProjectTokenSource(response.project_openrouter_token_source)
      setProjectModel(response.selected_model || DEFAULT_MODEL_ID)
      setProjectModelSource(response.selected_model_source)
      setMessage('Project AI settings saved.')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to save project AI settings')
    } finally {
      setSavingAi(false)
    }
  }

  const clearAiToken = async () => {
    setSavingAi(true)
    setError(null)
    setMessage(null)
    try {
      const response = await api.updateAdminAiSettings({ clear_openrouter_token: true })
      setProjectToken('')
      setProjectTokenConfigured(response.project_openrouter_token_configured)
      setProjectTokenSource(response.project_openrouter_token_source)
      setMessage('Project OpenRouter token cleared.')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to clear project AI token')
    } finally {
      setSavingAi(false)
    }
  }

  const saveTelegram = async () => {
    setSavingTelegram(true)
    setError(null)
    setMessage(null)
    try {
      const response = await api.updateAdminTelegramSettings({
        ...(telegramToken.trim() ? { bot_token: telegramToken.trim() } : {}),
      })
      setTelegramToken('')
      setTelegramTokenConfigured(response.workspace_bot_configured)
      setTelegramTokenSource(response.workspace_bot_source)
      setMessage('Workspace Telegram bot settings saved.')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to save Telegram bot settings')
    } finally {
      setSavingTelegram(false)
    }
  }

  const clearTelegramToken = async () => {
    setSavingTelegram(true)
    setError(null)
    setMessage(null)
    try {
      const response = await api.updateAdminTelegramSettings({ clear_bot_token: true })
      setTelegramToken('')
      setTelegramTokenConfigured(response.workspace_bot_configured)
      setTelegramTokenSource(response.workspace_bot_source)
      setMessage('Workspace Telegram bot token cleared.')
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Failed to clear Telegram bot token')
    } finally {
      setSavingTelegram(false)
    }
  }

  if (loading) return <LoadingBlock label="Loading integration settings" />

  return (
    <div className="space-y-4">
      {error ? (
        <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {message ? (
        <div className="rounded-lg border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
          {message}
        </div>
      ) : null}

      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle icon={KeyRound} label="Project AI gateway" />
          <div className="flex flex-wrap gap-2">
            <InfoBlock label="Token" value={aiStatus} />
            <InfoBlock label="Model source" value={projectModelSource} />
          </div>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(360px,1.2fr)]">
          <Field label="OpenRouter token">
            <div className="relative">
              <Input
                type={showSecrets ? 'text' : 'password'}
                value={projectToken}
                disabled={!canManageAi || savingAi}
                onChange={(event) => setProjectToken(event.target.value)}
                placeholder={projectTokenConfigured ? 'Leave empty to keep current token' : 'sk-or-v1-...'}
                className="pr-12 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSecrets((current) => !current)}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground"
                title={showSecrets ? 'Hide secrets' : 'Show secrets'}
              >
                {showSecrets ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </Field>
          <Field label="Shared model">
            <OpenRouterModelSelect
              value={projectModel}
              onChange={setProjectModel}
              models={models}
              loading={modelsLoading}
              error={modelsError}
              disabled={!canManageAi || savingAi}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" variant="primary" size="sm" disabled={!canManageAi || savingAi} onClick={() => void saveAi()}>
            <Save size={14} />
            {savingAi ? 'Saving...' : 'Save AI gateway'}
          </Button>
          <Button type="button" variant="secondary" size="sm" disabled={!canManageAi || savingAi} onClick={() => void clearAiToken()}>
            <Trash2 size={14} />
            Clear token
          </Button>
        </div>
      </section>

      <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <SectionTitle icon={Bot} label="Workspace Telegram bot" />
          <InfoBlock label="Status" value={telegramStatus} />
        </div>
        <div className="mt-4 max-w-2xl">
          <Field label="Bot token">
            <div className="relative">
              <Input
                type={showSecrets ? 'text' : 'password'}
                value={telegramToken}
                disabled={!canManageTelegram || savingTelegram}
                onChange={(event) => setTelegramToken(event.target.value)}
                placeholder={telegramTokenConfigured ? 'Leave empty to keep current bot token' : '123456789:AA...'}
                className="pr-12 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowSecrets((current) => !current)}
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground"
                title={showSecrets ? 'Hide secrets' : 'Show secrets'}
              >
                {showSecrets ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!canManageTelegram || savingTelegram}
            onClick={() => void saveTelegram()}
          >
            <Save size={14} />
            {savingTelegram ? 'Saving...' : 'Save Telegram bot'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!canManageTelegram || savingTelegram}
            onClick={() => void clearTelegramToken()}
          >
            <Trash2 size={14} />
            Clear token
          </Button>
        </div>
      </section>
    </div>
  )
}
