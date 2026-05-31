import { client } from '../apiClient'
import type {
  NotificationsResponse,
  AdminTelegramSettingsResponse,
  DeliveryEventsQuery,
  DeliveryEventsResponse,
  NotificationSettingsResponse,
  NotificationSettingsUpdateRequest,
  TelegramMessageTemplateMutationResponse,
  TelegramMessageTemplatePreviewRequest,
  TelegramMessageTemplatePreviewResponse,
  TelegramMessageTemplateTestSendRequest,
  TelegramMessageTemplateTestSendResponse,
  TelegramMessageTemplatesResponse,
  TelegramMessageTemplateUpdateRequest,
  TelegramMessageTemplateUpsertRequest,
  ClearTelegramControlContextRequest,
  ClearTelegramControlContextResponse,
  TelegramControlAiPreviewRequest,
  TelegramControlAiPreviewResponse,
  TelegramControlAiRunsResponse,
  TelegramControlInboundEventResponse,
  TelegramControlInboundEventsResponse,
  TelegramControlInboundPreviewRequest,
  TelegramControlInboundPreviewResponse,
  TelegramControlSettingsResponse,
  TelegramControlSettingsUpdateRequest,
  TelegramSettingsResponse,
  TelegramBotLinkResponse,
  TelegramSetupCheckRequest,
  TelegramSetupResponse,
} from '../apiTypes'

export const notificationApi = {
  async listNotifications(limit = 50): Promise<NotificationsResponse> {
    const res = await client.get<NotificationsResponse>(`/v1/notifications?limit=${limit}`)
    return res.data
  },

  async getNotificationSettings(): Promise<NotificationSettingsResponse> {
    const res = await client.get<NotificationSettingsResponse>('/v1/notifications/settings')
    return res.data
  },

  async updateNotificationSettings(
    payload: NotificationSettingsUpdateRequest
  ): Promise<NotificationSettingsResponse> {
    const res = await client.put<NotificationSettingsResponse>(
      '/v1/notifications/settings',
      payload
    )
    return res.data
  },

  async markNotificationRead(id: string): Promise<{ unread_count: number }> {
    const res = await client.post<{ unread_count: number }>(`/v1/notifications/${id}/read`)
    return res.data
  },

  async markAllNotificationsRead(): Promise<{ unread_count: number }> {
    const res = await client.post<{ unread_count: number }>('/v1/notifications/read-all')
    return res.data
  },

  async sendTestTelegramNotification(): Promise<{ delivered: boolean }> {
    const res = await client.post<{ delivered: boolean }>('/v1/notifications/test-telegram')
    return res.data
  },

  async getTelegramSettings(): Promise<TelegramSettingsResponse> {
    const res = await client.get<TelegramSettingsResponse>('/v1/telegram/settings')
    return res.data
  },

  async updateTelegramSettings(payload: {
    bot_token?: string
    bot_mode?: string
  }): Promise<TelegramSettingsResponse> {
    const res = await client.put<TelegramSettingsResponse>('/v1/telegram/settings', payload)
    return res.data
  },

  async getAdminTelegramSettings(): Promise<AdminTelegramSettingsResponse> {
    const res = await client.get<AdminTelegramSettingsResponse>('/v1/admin/telegram/settings')
    return res.data
  },

  async updateAdminTelegramSettings(payload: {
    bot_token?: string | null
    clear_bot_token?: boolean
  }): Promise<AdminTelegramSettingsResponse> {
    const res = await client.put<AdminTelegramSettingsResponse>(
      '/v1/admin/telegram/settings',
      payload,
    )
    return res.data
  },

  async checkTelegramSetup(
    payload: TelegramSetupCheckRequest = {},
  ): Promise<TelegramSetupResponse> {
    const res = await client.post<TelegramSetupResponse>('/v1/telegram/setup', payload)
    return res.data
  },

  async getTelegramBotLink(): Promise<TelegramBotLinkResponse> {
    const res = await client.get<TelegramBotLinkResponse>('/v1/telegram/bot-link')
    return res.data
  },

  async refreshTelegramBotLink(payload: {
    bot_token?: string | null
  } = {}): Promise<TelegramBotLinkResponse> {
    const res = await client.post<TelegramBotLinkResponse>('/v1/telegram/bot-link/refresh', payload)
    return res.data
  },

  async completeTelegramBotLink(payload: {
    bot_token?: string | null
  } = {}): Promise<TelegramBotLinkResponse> {
    const res = await client.post<TelegramBotLinkResponse>('/v1/telegram/bot-link', payload)
    return res.data
  },

  async getTelegramControlSettings(): Promise<TelegramControlSettingsResponse> {
    const res = await client.get<TelegramControlSettingsResponse>('/v1/telegram/control/settings')
    return res.data
  },

  async updateTelegramControlSettings(
    payload: TelegramControlSettingsUpdateRequest,
  ): Promise<TelegramControlSettingsResponse> {
    const res = await client.put<TelegramControlSettingsResponse>(
      '/v1/telegram/control/settings',
      payload,
    )
    return res.data
  },

  async clearTelegramControlContext(
    payload: ClearTelegramControlContextRequest = {},
  ): Promise<ClearTelegramControlContextResponse> {
    const res = await client.post<ClearTelegramControlContextResponse>(
      '/v1/telegram/control/context/clear',
      payload,
    )
    return res.data
  },

  async previewTelegramControlAi(
    payload: TelegramControlAiPreviewRequest,
  ): Promise<TelegramControlAiPreviewResponse> {
    const res = await client.post<TelegramControlAiPreviewResponse>(
      '/v1/telegram/control/ai/preview',
      payload,
    )
    return res.data
  },

  async listTelegramControlAiRuns(
    limit = 20,
    filters: { status?: string; source?: string; provider?: string; surface?: string } = {},
  ): Promise<TelegramControlAiRunsResponse> {
    const params = new URLSearchParams({ limit: String(limit) })
    if (filters.status) params.set('status', filters.status)
    if (filters.source) params.set('source', filters.source)
    if (filters.provider) params.set('provider', filters.provider)
    if (filters.surface) params.set('surface', filters.surface)
    const res = await client.get<TelegramControlAiRunsResponse>(
      `/v1/telegram/control/ai/runs?${params.toString()}`,
    )
    return res.data
  },

  async previewTelegramControlInbound(
    payload: TelegramControlInboundPreviewRequest,
  ): Promise<TelegramControlInboundPreviewResponse> {
    const res = await client.post<TelegramControlInboundPreviewResponse>(
      '/v1/telegram/control/inbound/preview',
      payload,
    )
    return res.data
  },

  async listTelegramControlInboundEvents(
    limit = 20,
    filters: { status?: string; event_kind?: string; chat_id?: string } = {},
  ): Promise<TelegramControlInboundEventsResponse> {
    const params = new URLSearchParams({ limit: String(limit) })
    if (filters.status) params.set('status', filters.status)
    if (filters.event_kind) params.set('event_kind', filters.event_kind)
    if (filters.chat_id) params.set('chat_id', filters.chat_id)
    const res = await client.get<TelegramControlInboundEventsResponse>(
      `/v1/telegram/control/inbound/events?${params.toString()}`,
    )
    return res.data
  },

  async getTelegramControlInboundEvent(id: string): Promise<TelegramControlInboundEventResponse> {
    const res = await client.get<TelegramControlInboundEventResponse>(
      `/v1/telegram/control/inbound/events/${encodeURIComponent(id)}`,
    )
    return res.data
  },

  async listTelegramMessageTemplates(
    templateKind = 'signal_card',
  ): Promise<TelegramMessageTemplatesResponse> {
    const res = await client.get<TelegramMessageTemplatesResponse>(
      `/v1/telegram/message-templates?template_kind=${encodeURIComponent(templateKind)}`,
    )
    return res.data
  },

  async createTelegramMessageTemplate(
    payload: TelegramMessageTemplateUpsertRequest,
  ): Promise<TelegramMessageTemplateMutationResponse> {
    const res = await client.post<TelegramMessageTemplateMutationResponse>(
      '/v1/telegram/message-templates',
      payload,
    )
    return res.data
  },

  async updateTelegramMessageTemplate(
    id: string,
    payload: TelegramMessageTemplateUpdateRequest,
  ): Promise<TelegramMessageTemplateMutationResponse> {
    const res = await client.patch<TelegramMessageTemplateMutationResponse>(
      `/v1/telegram/message-templates/${id}`,
      payload,
    )
    return res.data
  },

  async deleteTelegramMessageTemplate(id: string): Promise<void> {
    await client.delete(`/v1/telegram/message-templates/${id}`)
  },

  async previewTelegramMessageTemplate(
    payload: TelegramMessageTemplatePreviewRequest,
  ): Promise<TelegramMessageTemplatePreviewResponse> {
    const res = await client.post<TelegramMessageTemplatePreviewResponse>(
      '/v1/telegram/message-templates/preview',
      payload,
    )
    return res.data
  },

  async sendTelegramMessageTemplateTest(
    payload: TelegramMessageTemplateTestSendRequest,
  ): Promise<TelegramMessageTemplateTestSendResponse> {
    const res = await client.post<TelegramMessageTemplateTestSendResponse>(
      '/v1/telegram/message-templates/test-send',
      payload,
    )
    return res.data
  },

  async renderChartPreview(payload: {
    payload: Record<string, unknown>
    width?: number
    height?: number
    device_scale?: number
    wait_ms?: number
  }): Promise<Blob> {
    const res = await client.post<Blob>('/v1/render/chart', payload, {
      responseType: 'blob',
    })
    return res.data
  },

  async listDeliveryEvents(query: DeliveryEventsQuery = {}): Promise<DeliveryEventsResponse> {
    const params = new URLSearchParams()
    if (query.limit) params.set('limit', String(query.limit))
    if (query.channel) params.set('channel', query.channel)
    if (query.status) params.set('status', query.status)
    if (query.source_kind) params.set('source_kind', query.source_kind)
    if (query.source_id) params.set('source_id', query.source_id)
    const suffix = params.toString()
    const res = await client.get<DeliveryEventsResponse>(
      suffix ? `/v1/delivery/events?${suffix}` : '/v1/delivery/events',
    )
    return res.data
  },
}
