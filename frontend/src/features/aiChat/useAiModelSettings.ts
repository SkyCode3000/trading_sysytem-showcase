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
    selectedModel,
  }
}
