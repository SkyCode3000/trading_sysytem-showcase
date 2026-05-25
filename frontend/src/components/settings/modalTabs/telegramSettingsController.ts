import { useEffect, useState } from 'react'
import type { TelegramSettingsResponse } from '../../../lib/api'
import { api } from '../../../lib/api'
import { useNotificationsStore } from '../../../store/notificationsStore'

export function useTelegramSettingsController() {
  const refreshNotificationSettings = useNotificationsStore((state) => state.initialize)
  const [token, setToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testingBot, setTestingBot] = useState(false)
  const [linkingBot, setLinkingBot] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [botTestMessage, setBotTestMessage] = useState<string | null>(null)
  const [botLinkUrl, setBotLinkUrl] = useState<string | null>(null)
  const [botLinkCode, setBotLinkCode] = useState<string | null>(null)
  const [settings, setSettings] = useState<TelegramSettingsResponse | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getTelegramSettings()
      .then((response) => {
        if (cancelled) return
        setSettings(response)
        setToken(response.bot_token ?? '')
        if (response.delivery_available) {
          api
            .getTelegramBotLink()
            .then((link) => {
              if (!cancelled) {
                setBotLinkUrl(link.start_url ?? null)
                setBotLinkCode(link.code)
              }
            })
            .catch(() => undefined)
        }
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
    setBotTestMessage(null)
    try {
      const trimmed = token.trim()
      const response = await api.updateTelegramSettings(
        isRedactedToken(trimmed) ? {} : { bot_token: token },
      )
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

  const handleTestBot = async () => {
    setTestingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      const trimmed = token.trim()
      const response = await api.checkTelegramSetup(
        trimmed && !isRedactedToken(trimmed) ? { bot_token: trimmed } : {},
      )
      const tokenStep = response.steps.find((step) => step.id === 'bot_token')
      if (tokenStep?.status === 'ok') {
        const botName = response.bot?.username
          ? `@${response.bot.username}`
          : response.bot?.first_name ?? 'Telegram bot'
        setBotTestMessage(`Bot token is valid: ${botName}. Sending a message still requires chat_id.`)
      } else {
        setError(tokenStep?.message ?? 'Telegram bot token is not valid')
      }
    } catch {
      setError('Failed to test Telegram bot token')
    } finally {
      setTestingBot(false)
    }
  }

  const handlePrepareBotLink = async () => {
    setLinkingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      const link = await api.getTelegramBotLink()
      setBotLinkUrl(link.start_url ?? null)
      setBotLinkCode(link.code)
      setBotTestMessage(link.message)
    } catch {
      setError('Failed to prepare Telegram bot link')
    } finally {
      setLinkingBot(false)
    }
  }

  const handleCompleteBotLink = async () => {
    setLinkingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      const trimmed = token.trim()
      const link = await api.completeTelegramBotLink(
        trimmed && !isRedactedToken(trimmed) ? { bot_token: trimmed } : {},
      )
      setBotLinkUrl(link.start_url ?? null)
      setBotLinkCode(link.code)
      setBotTestMessage(`Linked Telegram chat ${link.chat_id}.`)
      await refreshNotificationSettings()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Failed to link Telegram chat')
    } finally {
      setLinkingBot(false)
    }
  }

  const canTestBot = Boolean(
    token.trim() || settings?.personal_bot_configured || settings?.default_bot_available,
  )

  return {
    token,
    setToken,
    showToken,
    setShowToken,
    saving,
    testingBot,
    linkingBot,
    saved,
    error,
    botTestMessage,
    botLinkUrl,
    botLinkCode,
    personalReady: settings?.personal_bot_configured ?? false,
    fallbackReady: settings?.default_bot_available ?? false,
    deliveryReady: settings?.delivery_available ?? false,
    canTestBot,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
  }
}

function isRedactedToken(value: string) {
  return value.startsWith('***')
}
