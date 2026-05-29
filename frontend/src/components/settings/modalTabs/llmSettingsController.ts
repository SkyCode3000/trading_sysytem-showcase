import { useEffect, useState } from 'react'
import { api } from '../../../lib/api'
import {
  DEFAULT_MODEL_ID,
  type OrModel,
} from '../settingsModalConfig'

export function useLlmSettingsController() {
  const [token, setToken] = useState('')
  const [model, setModel] = useState(DEFAULT_MODEL_ID)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showToken, setShowToken] = useState(false)
  const [models, setModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)
  const [usingProjectGateway, setUsingProjectGateway] = useState(false)
  const [projectGatewayAvailable, setProjectGatewayAvailable] = useState(false)
  const [tokenConfigured, setTokenConfigured] = useState(false)

  useEffect(() => {
    api
      .getAiSettings()
      .then((settings) => {
        const managed = Boolean(settings.using_project_gateway)
        setUsingProjectGateway(managed)
        setProjectGatewayAvailable(Boolean(settings.project_gateway_available))
        setTokenConfigured(Boolean(settings.token_configured ?? settings.openrouter_token))
        setToken(managed ? '' : settings.openrouter_token ?? '')
        const raw = settings.effective_model ?? settings.selected_model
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
      setTokenConfigured(token.trim().length > 0)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2000)
    } catch {
      setError('Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const selectedModel = models.find((item) => item.id === model)
  const hasToken = usingProjectGateway ? tokenConfigured : token.trim().length > 0
  const catalogReady = models.length > 0 && !modelsLoading

  return {
    token,
    setToken,
    model,
    setModel,
    saving,
    saved,
    error,
    showToken,
    setShowToken,
    models,
    modelsLoading,
    modelsError,
    selectedModel,
    hasToken,
    catalogReady,
    usingProjectGateway,
    projectGatewayAvailable,
    handleSave,
  }
}
