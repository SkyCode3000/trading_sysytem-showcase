import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'
import { DEFAULT_MODEL_ID } from './prompt'
import type { OrModel } from './types'

function isValidModelId(modelId: string): boolean {
  return /^[\w.-]+\/[\w.\-:]+$/.test(modelId)
}

function modelTokenCost(model: OrModel): number {
  const prompt = parseFloat(model.pricing?.prompt ?? '')
  const completion = parseFloat(model.pricing?.completion ?? '')
  return (Number.isFinite(prompt) ? prompt : Number.MAX_SAFE_INTEGER / 2) +
    (Number.isFinite(completion) ? completion : Number.MAX_SAFE_INTEGER / 2)
}

export function useAiModelSettings(settingsRevision?: number) {
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [models, setModels] = useState<OrModel[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelSearch, setModelSearch] = useState('')
  const [hasToken, setHasToken] = useState(false)
  const modelMenuRef = useRef<HTMLDivElement>(null)

  const loadModels = useCallback(async () => {
    if (models.length > 0) return
    setModelsLoading(true)
    try {
      const response = await api.listAiModels()
      const sorted = (response.data ?? []).sort((a: OrModel, b: OrModel) => {
        const costDelta = modelTokenCost(a) - modelTokenCost(b)
        if (costDelta !== 0) return costDelta
        return (a.name ?? a.id).localeCompare(b.name ?? b.id)
      })
      setModels(sorted)
    } catch {
      // Model list is optional UI data; settings still work without it.
    } finally {
      setModelsLoading(false)
    }
  }, [models.length])

  const selectModel = useCallback((modelId: string) => {
    setSelectedModel(modelId)
    setModelMenuOpen(false)
    setModelSearch('')
    api.updateAiSettings({ selected_model: modelId }).catch(() => {})
  }, [])

  useEffect(() => {
    let cancelled = false
    api.getAiSettings()
      .then((settings) => {
        if (cancelled) return
        setHasToken(!!settings.openrouter_token)
        if (settings.selected_model) {
          setSelectedModel(isValidModelId(settings.selected_model)
            ? settings.selected_model
            : DEFAULT_MODEL_ID)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasToken(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [settingsRevision])

  return {
    hasToken,
    modelMenuOpen,
    modelMenuRef,
    modelSearch,
    models,
    modelsLoading,
    selectedModel,
    loadModels,
    selectModel,
    setModelMenuOpen,
    setModelSearch,
  }
}
