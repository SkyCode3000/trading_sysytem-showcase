import { useCallback, useEffect, useState } from 'react'
import type {
  TelegramBotLinkResponse,
  TelegramControlInboundEventSummary,
  TelegramControlInboundPreviewResponse,
  TelegramControlAiPreviewResponse,
  TelegramSettingsResponse,
} from '../../../lib/api'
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
  const [botLinkSessionId, setBotLinkSessionId] = useState<string | null>(null)
  const [botLinkExpiresAt, setBotLinkExpiresAt] = useState<number | null>(null)
  const [linkedChatId, setLinkedChatId] = useState<string | null>(null)
  const [linkedBotLabel, setLinkedBotLabel] = useState<string | null>(null)
  const [aiPreviewText, setAiPreviewText] = useState('What can I do from Telegram?')
  const [previewingAi, setPreviewingAi] = useState(false)
  const [aiPreview, setAiPreview] = useState<TelegramControlAiPreviewResponse | null>(null)
  const [aiPreviewError, setAiPreviewError] = useState<string | null>(null)
  const [inboundPreviewText, setInboundPreviewText] = useState('/help')
  const [previewingInbound, setPreviewingInbound] = useState(false)
  const [inboundPreview, setInboundPreview] = useState<TelegramControlInboundPreviewResponse | null>(null)
  const [inboundPreviewError, setInboundPreviewError] = useState<string | null>(null)
  const [inboundEvents, setInboundEvents] = useState<TelegramControlInboundEventSummary[]>([])
  const [loadingInboundEvents, setLoadingInboundEvents] = useState(false)
  const [inboundEventsError, setInboundEventsError] = useState<string | null>(null)
  const [settings, setSettings] = useState<TelegramSettingsResponse | null>(null)

  const applyBotLink = useCallback((link: TelegramBotLinkResponse) => {
    setBotLinkUrl(link.start_url ?? null)
    setBotLinkCode(link.code)
    setBotLinkSessionId(link.session_id ?? null)
    setBotLinkExpiresAt(link.code_expires_at ?? null)
    setLinkedChatId(link.chat_id ?? null)
    setLinkedBotLabel(formatBotLabel(link.bot))
  }, [])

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
              if (!cancelled) applyBotLink(link)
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
  }, [applyBotLink])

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
      applyBotLink(link)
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
      applyBotLink(link)
      setBotTestMessage(`Linked Telegram chat ${link.chat_id}.`)
      await refreshNotificationSettings()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Failed to link Telegram chat')
    } finally {
      setLinkingBot(false)
    }
  }

  const handlePreviewTelegramAi = async () => {
    const text = aiPreviewText.trim()
    if (!text) return

    setPreviewingAi(true)
    setAiPreview(null)
    setAiPreviewError(null)
    try {
      const response = await api.previewTelegramControlAi({
        text,
        mode: 'route',
        context_scope: 'user_private',
        source_refs: [{ kind: 'ui', id: 'telegram-settings', label: 'Telegram settings' }],
        safe_context: {
          surface: 'settings.telegram',
          delivery_ready: settings?.delivery_available ?? false,
          personal_bot_configured: settings?.personal_bot_configured ?? false,
          default_bot_available: settings?.default_bot_available ?? false,
          linked_chat_id: linkedChatId,
          link_session_id: botLinkSessionId,
        },
      })
      setAiPreview(response)
    } catch (error) {
      setAiPreviewError(error instanceof Error ? error.message : 'Failed to preview Telegram AI')
    } finally {
      setPreviewingAi(false)
    }
  }

  const handlePreviewTelegramInbound = async () => {
    const text = inboundPreviewText.trim()
    if (!text) return

    setPreviewingInbound(true)
    setInboundPreview(null)
    setInboundPreviewError(null)
    try {
      const now = Date.now()
      const response = await api.previewTelegramControlInbound({
        update: {
          update_id: now,
          message: {
            message_id: now % 1_000_000,
            chat: {
              id: linkedChatId ?? 'preview-chat',
              type: 'private',
            },
            from: {
              id: 1,
              username: 'preview_user',
              first_name: 'Preview',
            },
            text,
          },
        },
      })
      setInboundPreview(response)
    } catch (error) {
      setInboundPreviewError(
        error instanceof Error ? error.message : 'Failed to preview Telegram command',
      )
    } finally {
      setPreviewingInbound(false)
    }
  }

  const refreshInboundEvents = useCallback(async () => {
    setLoadingInboundEvents(true)
    setInboundEventsError(null)
    try {
      const response = await api.listTelegramControlInboundEvents(20)
      setInboundEvents(response.events)
    } catch (error) {
      setInboundEventsError(
        error instanceof Error ? error.message : 'Failed to load Telegram Control audit',
      )
    } finally {
      setLoadingInboundEvents(false)
    }
  }, [])

  const canTestBot = Boolean(
    token.trim() || settings?.personal_bot_configured || settings?.default_bot_available,
  )
  const canPreviewAi = aiPreviewText.trim().length > 0
  const canPreviewInbound = inboundPreviewText.trim().length > 0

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
    botLinkSessionId,
    botLinkExpiresAt,
    linkedChatId,
    linkedBotLabel,
    aiPreviewText,
    setAiPreviewText,
    previewingAi,
    aiPreview,
    aiPreviewError,
    inboundPreviewText,
    setInboundPreviewText,
    previewingInbound,
    inboundPreview,
    inboundPreviewError,
    inboundEvents,
    loadingInboundEvents,
    inboundEventsError,
    personalReady: settings?.personal_bot_configured ?? false,
    fallbackReady: settings?.default_bot_available ?? false,
    deliveryReady: settings?.delivery_available ?? false,
    canTestBot,
    canPreviewAi,
    canPreviewInbound,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
    handlePreviewTelegramAi,
    handlePreviewTelegramInbound,
    refreshInboundEvents,
  }
}

export type TelegramSettingsController = ReturnType<typeof useTelegramSettingsController>

function isRedactedToken(value: string) {
  return value.startsWith('***')
}

function formatBotLabel(bot: TelegramBotLinkResponse['bot']) {
  if (!bot) return null
  return bot.username ? `@${bot.username}` : bot.first_name
}
