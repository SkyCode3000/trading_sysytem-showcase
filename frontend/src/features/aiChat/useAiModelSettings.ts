import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { DEFAULT_MODEL_ID } from './prompt'

function isValidModelId(modelId: string): boolean {
  return /^[\w.-]+\/[\w.\-:]+$/.test(modelId)
}

export function useAiModelSettings(settingsRevision?: number) {
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL_ID)
  const [hasToken, setHasToken] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.getAiSettings()
      .then((settings) => {
        if (cancelled) return
        setHasToken(Boolean(settings.token_configured ?? settings.openrouter_token))
        const model = settings.effective_model ?? settings.selected_model
        if (model) {
          setSelectedModel(isValidModelId(model)
            ? model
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
    selectedModel,
  }
}
