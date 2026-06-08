import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import {
  api,
  type TelegramMessageTemplate,
  type TelegramTemplateMacro,
} from '../../../lib/api'
import {
  telegramTemplateToDraft as templateToDraft,
  type TelegramTemplateDraft,
} from './telegramTemplateDraft'

type UseTelegramTemplateCatalogOptions = {
  loadErrorMessage: string
  setDraft: Dispatch<SetStateAction<TelegramTemplateDraft>>
  setError: Dispatch<SetStateAction<string | null>>
}

export function useTelegramTemplateCatalog({
  loadErrorMessage,
  setDraft,
  setError,
}: UseTelegramTemplateCatalogOptions) {
  const [templates, setTemplates] = useState<TelegramMessageTemplate[]>([])
  const [presets, setPresets] = useState<TelegramMessageTemplate[]>([])
  const [macros, setMacros] = useState<TelegramTemplateMacro[]>([])
  const [telegramChatIdFallback, setTelegramChatIdFallback] = useState<string | null>(null)

  const loadTemplates = useCallback(async () => {
    setError(null)
    try {
      const response = await api.listTelegramMessageTemplates('signal_card')
      setTemplates(response.templates)
      setPresets(response.presets)
      setMacros(response.macros)
      if (response.presets.length > 0) {
        setDraft(templateToDraft(response.presets[0]))
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : loadErrorMessage)
    }
  }, [loadErrorMessage, setDraft, setError])

  useEffect(() => {
    void loadTemplates()
    api
      .getNotificationSettings()
      .then((settings) => setTelegramChatIdFallback(settings.channels.telegram_chat_id ?? null))
      .catch(() => undefined)
  }, [loadTemplates])

  return {
    templates,
    presets,
    macros,
    setMacros,
    loadTemplates,
    telegramChatIdFallback,
  }
}
