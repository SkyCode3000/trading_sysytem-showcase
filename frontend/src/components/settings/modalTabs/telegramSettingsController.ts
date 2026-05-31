import { useCallback, useEffect, useState } from 'react'
import type {
  TelegramBotLinkResponse,
  TelegramControlAiRunSummary,
  TelegramControlInboundEventDetail,
  TelegramControlInboundEventSummary,
  TelegramControlInboundPreviewRequest,
  TelegramControlInboundPreviewResponse,
  TelegramControlAiPreviewResponse,
  TelegramControlSettingsResponse,
  TelegramControlSettingsUpdateRequest,
  TelegramSettingsResponse,
} from '../../../lib/api'
import { api } from '../../../lib/api'
import { useNotificationsStore } from '../../../store/notificationsStore'

type TelegramBotMode = 'auto' | 'workspace_default' | 'personal_bot'

export function useTelegramSettingsController() {
  const refreshNotificationSettings = useNotificationsStore((state) => state.initialize)
  const [token, setToken] = useState('')
  const [botMode, setBotMode] = useState<TelegramBotMode>('auto')
  const [showToken, setShowToken] = useState(false)
  const [saving, setSaving] = useState(false)
  const [testingBot, setTestingBot] = useState(false)
  const [linkingBot, setLinkingBot] = useState(false)
  const [unlinkingBot, setUnlinkingBot] = useState(false)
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
  const [aiRuns, setAiRuns] = useState<TelegramControlAiRunSummary[]>([])
  const [loadingAiRuns, setLoadingAiRuns] = useState(false)
  const [aiRunsError, setAiRunsError] = useState<string | null>(null)
  const [aiRunStatusFilter, setAiRunStatusFilter] = useState('all')
  const [aiRunSourceFilter, setAiRunSourceFilter] = useState('all')
  const [aiRunProviderFilter, setAiRunProviderFilter] = useState('all')
  const [inboundPreviewText, setInboundPreviewText] = useState('/help')
  const [inboundPreviewKind, setInboundPreviewKind] = useState<'text' | 'voice' | 'callback'>('text')
  const [previewingInbound, setPreviewingInbound] = useState(false)
  const [inboundPreview, setInboundPreview] = useState<TelegramControlInboundPreviewResponse | null>(null)
  const [inboundPreviewError, setInboundPreviewError] = useState<string | null>(null)
  const [inboundEvents, setInboundEvents] = useState<TelegramControlInboundEventSummary[]>([])
  const [selectedInboundEventId, setSelectedInboundEventId] = useState<string | null>(null)
  const [inboundEventDetail, setInboundEventDetail] = useState<TelegramControlInboundEventDetail | null>(null)
  const [loadingInboundEventDetail, setLoadingInboundEventDetail] = useState(false)
  const [inboundEventDetailError, setInboundEventDetailError] = useState<string | null>(null)
  const [loadingInboundEvents, setLoadingInboundEvents] = useState(false)
  const [inboundEventsError, setInboundEventsError] = useState<string | null>(null)
  const [inboundEventStatusFilter, setInboundEventStatusFilter] = useState('all')
  const [inboundEventKindFilter, setInboundEventKindFilter] = useState('all')
  const [inboundEventChatFilter, setInboundEventChatFilter] = useState('')
  const [controlSettings, setControlSettings] = useState<TelegramControlSettingsResponse | null>(null)
  const [savingControlSettings, setSavingControlSettings] = useState(false)
  const [controlSettingsError, setControlSettingsError] = useState<string | null>(null)
  const [controlSettingsMessage, setControlSettingsMessage] = useState<string | null>(null)
  const [contextTtlDraft, setContextTtlDraft] = useState('24')
  const [clearingControlContext, setClearingControlContext] = useState(false)
  const [settings, setSettings] = useState<TelegramSettingsResponse | null>(null)
  const [demoVideoUrl, setDemoVideoUrl] = useState(() =>
    typeof window === 'undefined'
      ? ''
      : window.localStorage.getItem('telegram.demoVideoUrl') ?? '',
  )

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
        setBotMode(normalizeBotMode(response.bot_mode))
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
    api
      .getTelegramControlSettings()
      .then((response) => {
        if (!cancelled) setControlSettings(response)
        if (!cancelled) setContextTtlDraft(String(response.settings.context_ttl_hours))
      })
      .catch((error) => {
        if (!cancelled) {
          setControlSettingsError(
            error instanceof Error ? error.message : 'Failed to load Telegram Control settings',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [applyBotLink])

  const persistTelegramSettings = useCallback(
    async (nextMode: TelegramBotMode = botMode) => {
      const trimmed = token.trim()
      const response = await api.updateTelegramSettings({
        bot_mode: nextMode,
        ...(nextMode === 'personal_bot' && trimmed && !isRedactedToken(trimmed)
          ? { bot_token: trimmed }
          : {}),
      })
      setSettings(response)
      setToken(response.bot_token ?? '')
      setBotMode(normalizeBotMode(response.bot_mode))
      return response
    },
    [botMode, token],
  )

  const handleSave = async (nextMode: TelegramBotMode = botMode) => {
    setSaving(true)
    setSaved(false)
    setError(null)
    setBotTestMessage(null)
    try {
      await persistTelegramSettings(nextMode)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2200)
      return true
    } catch {
      setError('Failed to save Telegram settings')
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleTestBot = async (nextMode: TelegramBotMode = botMode) => {
    setTestingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      const trimmed = token.trim()
      const response = await api.checkTelegramSetup(
        nextMode === 'personal_bot' && trimmed && !isRedactedToken(trimmed)
          ? { bot_token: trimmed }
          : {},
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

  const handlePrepareBotLink = async (nextMode: TelegramBotMode = botMode) => {
    setLinkingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      setBotMode(nextMode)
      await persistTelegramSettings(nextMode)
      const trimmed = token.trim()
      const link = await api.refreshTelegramBotLink(
        nextMode === 'personal_bot' && trimmed && !isRedactedToken(trimmed)
          ? { bot_token: trimmed }
          : {},
      )
      applyBotLink(link)
      setBotTestMessage(link.message)
    } catch {
      setError('Failed to prepare Telegram bot link')
    } finally {
      setLinkingBot(false)
    }
  }

  const handleCompleteBotLink = async (nextMode: TelegramBotMode = botMode) => {
    setLinkingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      const trimmed = token.trim()
      const tokenOverride =
        nextMode === 'personal_bot' && trimmed && !isRedactedToken(trimmed) ? trimmed : null
      setBotMode(nextMode)
      await persistTelegramSettings(nextMode)
      const link = await api.completeTelegramBotLink(
        tokenOverride
          ? { bot_token: tokenOverride }
          : {},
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

  const handleUnlinkBot = async () => {
    setUnlinkingBot(true)
    setError(null)
    setBotTestMessage(null)
    try {
      await api.updateNotificationSettings({
        channels: {
          telegram_enabled: false,
          telegram_chat_id: null,
        },
      })
      setLinkedChatId(null)
      setBotTestMessage('Telegram chat unlinked. Bot source is still saved.')
      await refreshNotificationSettings()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Failed to unlink Telegram chat')
    } finally {
      setUnlinkingBot(false)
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
      const chat = {
        id: linkedChatId ?? 'preview-chat',
        type: 'private',
      }
      const from = {
        id: 1,
        username: 'preview_user',
        first_name: 'Preview',
      }
      const message = {
        message_id: now % 1_000_000,
        chat,
        from,
      }
      const response = await api.previewTelegramControlInbound({
        ...buildInboundPreviewPayload(inboundPreviewKind, now, message, text),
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
      const response = await api.listTelegramControlInboundEvents(20, {
        status: inboundEventStatusFilter,
        event_kind: inboundEventKindFilter,
        chat_id: inboundEventChatFilter.trim(),
      })
      setInboundEvents(response.events)
      if (selectedInboundEventId && !response.events.some((event) => event.id === selectedInboundEventId)) {
        setSelectedInboundEventId(null)
        setInboundEventDetail(null)
      }
    } catch (error) {
      setInboundEventsError(
        error instanceof Error ? error.message : 'Failed to load Telegram Control audit',
      )
    } finally {
      setLoadingInboundEvents(false)
    }
  }, [inboundEventChatFilter, inboundEventKindFilter, inboundEventStatusFilter, selectedInboundEventId])

  const refreshAiRuns = useCallback(async () => {
    setLoadingAiRuns(true)
    setAiRunsError(null)
    try {
      const response = await api.listTelegramControlAiRuns(20, {
        status: aiRunStatusFilter,
        source: aiRunSourceFilter,
        provider: aiRunProviderFilter,
        surface: 'telegram_control',
      })
      setAiRuns(response.runs)
    } catch (error) {
      setAiRunsError(error instanceof Error ? error.message : 'Failed to load AI Gateway runs')
    } finally {
      setLoadingAiRuns(false)
    }
  }, [aiRunProviderFilter, aiRunSourceFilter, aiRunStatusFilter])

  const loadInboundEventDetail = useCallback(async (eventId: string) => {
    setSelectedInboundEventId(eventId)
    setLoadingInboundEventDetail(true)
    setInboundEventDetailError(null)
    try {
      const response = await api.getTelegramControlInboundEvent(eventId)
      setInboundEventDetail(response.event)
    } catch (error) {
      setInboundEventDetail(null)
      setInboundEventDetailError(
        error instanceof Error ? error.message : 'Failed to load Telegram Control audit detail',
      )
    } finally {
      setLoadingInboundEventDetail(false)
    }
  }, [])

  const updateControlSettings = useCallback(
    async (patch: TelegramControlSettingsUpdateRequest) => {
      setSavingControlSettings(true)
      setControlSettingsError(null)
      setControlSettingsMessage(null)
      try {
        const response = await api.updateTelegramControlSettings(patch)
        setControlSettings(response)
        setContextTtlDraft(String(response.settings.context_ttl_hours))
      } catch (error) {
        setControlSettingsError(
          error instanceof Error ? error.message : 'Failed to save Telegram Control settings',
        )
      } finally {
        setSavingControlSettings(false)
      }
    },
    [],
  )

  const saveControlContextTtl = useCallback(async () => {
    const context_ttl_hours = Number(contextTtlDraft)
    if (!Number.isFinite(context_ttl_hours)) {
      setControlSettingsError('Context TTL must be a number')
      return
    }
    await updateControlSettings({ context_ttl_hours })
  }, [contextTtlDraft, updateControlSettings])

  const clearControlContext = useCallback(async () => {
    setClearingControlContext(true)
    setControlSettingsError(null)
    setControlSettingsMessage(null)
    try {
      const response = await api.clearTelegramControlContext({
        chat_id: linkedChatId ?? undefined,
      })
      setControlSettingsMessage(response.message)
    } catch (error) {
      setControlSettingsError(
        error instanceof Error ? error.message : 'Failed to clear Telegram Control context',
      )
    } finally {
      setClearingControlContext(false)
    }
  }, [linkedChatId])

  const toggleCommandGroup = useCallback(
    (groupId: string, enabled: boolean) => {
      const current = controlSettings?.settings.allowed_command_groups ?? []
      const next = enabled
        ? Array.from(new Set([...current.filter((item) => item !== '*'), groupId]))
        : current.filter((item) => item !== groupId && item !== '*')
      void updateControlSettings({ allowed_command_groups: next })
    },
    [controlSettings?.settings.allowed_command_groups, updateControlSettings],
  )

  const toggleAiMode = useCallback(
    (mode: string, enabled: boolean) => {
      const current = controlSettings?.settings.allowed_ai_modes ?? []
      const next = enabled
        ? Array.from(new Set([...current, mode]))
        : current.filter((item) => item !== mode && item !== '*')
      void updateControlSettings({ allowed_ai_modes: next })
    },
    [controlSettings?.settings.allowed_ai_modes, updateControlSettings],
  )

  const canTestBot = Boolean(
    botMode === 'personal_bot'
      ? token.trim() || settings?.personal_bot_configured
      : botMode === 'workspace_default'
        ? settings?.default_bot_available
        : settings?.default_bot_available || settings?.personal_bot_configured,
  )
  const canPreviewAi = aiPreviewText.trim().length > 0
  const canPreviewInbound = inboundPreviewText.trim().length > 0

  return {
    token,
    setToken,
    botMode,
    setBotMode,
    showToken,
    setShowToken,
    saving,
    testingBot,
    linkingBot,
    unlinkingBot,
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
    aiRuns,
    loadingAiRuns,
    aiRunsError,
    aiRunStatusFilter,
    setAiRunStatusFilter,
    aiRunSourceFilter,
    setAiRunSourceFilter,
    aiRunProviderFilter,
    setAiRunProviderFilter,
    inboundPreviewText,
    setInboundPreviewText,
    inboundPreviewKind,
    setInboundPreviewKind,
    previewingInbound,
    inboundPreview,
    inboundPreviewError,
    inboundEvents,
    selectedInboundEventId,
    inboundEventDetail,
    loadingInboundEventDetail,
    inboundEventDetailError,
    loadingInboundEvents,
    inboundEventsError,
    inboundEventStatusFilter,
    setInboundEventStatusFilter,
    inboundEventKindFilter,
    setInboundEventKindFilter,
    inboundEventChatFilter,
    setInboundEventChatFilter,
    controlSettings,
    savingControlSettings,
    controlSettingsError,
    controlSettingsMessage,
    contextTtlDraft,
    setContextTtlDraft,
    clearingControlContext,
    personalReady: settings?.personal_bot_configured ?? false,
    fallbackReady: settings?.default_bot_available ?? false,
    effectiveBotSource: settings?.effective_bot_source ?? 'not_configured',
    demoVideoUrl,
    setDemoVideoUrl,
    saveDemoVideoUrl: (url: string) => {
      setDemoVideoUrl(url)
      if (typeof window !== 'undefined') {
        const trimmed = url.trim()
        if (trimmed) window.localStorage.setItem('telegram.demoVideoUrl', trimmed)
        else window.localStorage.removeItem('telegram.demoVideoUrl')
      }
    },
    deliveryReady: settings?.delivery_available ?? false,
    canTestBot,
    canPreviewAi,
    canPreviewInbound,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
    handleUnlinkBot,
    handlePreviewTelegramAi,
    refreshAiRuns,
    handlePreviewTelegramInbound,
    refreshInboundEvents,
    loadInboundEventDetail,
    updateControlSettings,
    saveControlContextTtl,
    clearControlContext,
    toggleCommandGroup,
    toggleAiMode,
  }
}

export type TelegramSettingsController = ReturnType<typeof useTelegramSettingsController>

function isRedactedToken(value: string) {
  return value.startsWith('***')
}

function normalizeBotMode(value: string | undefined): TelegramBotMode {
  if (value === 'workspace_default' || value === 'personal_bot') return value
  return 'auto'
}

function formatBotLabel(bot: TelegramBotLinkResponse['bot']) {
  if (!bot) return null
  return bot.username ? `@${bot.username}` : bot.first_name
}

type InboundPreviewKind = 'text' | 'voice' | 'callback'
type PreviewMessage = NonNullable<TelegramControlInboundPreviewRequest['update']['message']>

function buildInboundPreviewPayload(
  kind: InboundPreviewKind,
  updateId: number,
  message: PreviewMessage,
  text: string,
): TelegramControlInboundPreviewRequest {
  if (kind === 'callback') {
    return {
      update: {
        update_id: updateId,
        callback_query: {
          id: `preview-callback-${updateId}`,
          from: message.from,
          data: text,
          message,
        },
      },
    }
  }

  if (kind === 'voice') {
    return {
      update: {
        update_id: updateId,
        message: {
          ...message,
          voice: {
            file_id: `preview-voice-${updateId}`,
            duration: 3,
            mime_type: 'audio/ogg',
            file_size: 0,
          },
        },
      },
      synthetic_voice_transcript: text,
    }
  }

  return {
    update: {
      update_id: updateId,
      message: {
        ...message,
        text,
      },
    },
  }
}
