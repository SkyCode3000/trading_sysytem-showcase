import type {
  TelegramBotLinkResponse,
  TelegramControlInboundPreviewRequest,
  TelegramControlSettingsUpdateRequest,
  TelegramSettingsResponse,
} from '../../../lib/api'

export type TelegramBotMode = 'auto' | 'workspace_default' | 'personal_bot'
export type InboundPreviewKind = 'text' | 'voice' | 'callback'

export type PreviewMessage = NonNullable<TelegramControlInboundPreviewRequest['update']['message']>

export function isRedactedTelegramToken(value: string) {
  return value.startsWith('***')
}

export function normalizeTelegramBotMode(value: string | undefined): TelegramBotMode {
  if (value === 'workspace_default' || value === 'personal_bot') return value
  return 'auto'
}

export function formatTelegramBotLabel(bot: TelegramBotLinkResponse['bot']) {
  if (!bot) return null
  return bot.username ? `@${bot.username}` : bot.first_name
}

export function buildTelegramSettingsUpdatePayload(mode: TelegramBotMode, token: string) {
  const trimmed = token.trim()
  return {
    bot_mode: mode,
    ...(mode === 'personal_bot' && trimmed && !isRedactedTelegramToken(trimmed)
      ? { bot_token: trimmed }
      : {}),
  }
}

export function buildTelegramBotTokenOverride(mode: TelegramBotMode, token: string) {
  const trimmed = token.trim()
  return mode === 'personal_bot' && trimmed && !isRedactedTelegramToken(trimmed)
    ? { bot_token: trimmed }
    : {}
}

export function getTelegramBotTokenOverrideValue(mode: TelegramBotMode, token: string) {
  const trimmed = token.trim()
  return mode === 'personal_bot' && trimmed && !isRedactedTelegramToken(trimmed) ? trimmed : null
}

export function canTestTelegramBot(
  mode: TelegramBotMode,
  token: string,
  settings: Pick<TelegramSettingsResponse, 'personal_bot_configured' | 'default_bot_available'> | null,
) {
  if (mode === 'personal_bot') return Boolean(token.trim() || settings?.personal_bot_configured)
  if (mode === 'workspace_default') return Boolean(settings?.default_bot_available)
  return Boolean(settings?.default_bot_available || settings?.personal_bot_configured)
}

export function buildTelegramInboundPreviewMessage(
  linkedChatId: string | null,
  now: number,
): PreviewMessage {
  return {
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
  }
}

export function buildInboundPreviewPayload(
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

export function buildInboundEventFilters(status: string, kind: string, chatId: string) {
  return {
    status,
    event_kind: kind,
    chat_id: chatId.trim(),
  }
}

export function buildAiRunFilters(status: string, source: string, provider: string) {
  return {
    status,
    source,
    provider,
    surface: 'telegram_control',
  }
}

export function parseContextTtlDraft(value: string):
  | { ok: true; patch: TelegramControlSettingsUpdateRequest }
  | { ok: false; message: string } {
  const context_ttl_hours = Number(value)
  if (!Number.isFinite(context_ttl_hours)) {
    return { ok: false, message: 'Context TTL must be a number' }
  }
  return { ok: true, patch: { context_ttl_hours } }
}

export function toggleAllowedCommandGroup(current: string[], groupId: string, enabled: boolean) {
  return enabled
    ? Array.from(new Set([...current.filter((item) => item !== '*'), groupId]))
    : current.filter((item) => item !== groupId && item !== '*')
}

export function toggleAllowedAiMode(current: string[], mode: string, enabled: boolean) {
  return enabled
    ? Array.from(new Set([...current, mode]))
    : current.filter((item) => item !== mode && item !== '*')
}
