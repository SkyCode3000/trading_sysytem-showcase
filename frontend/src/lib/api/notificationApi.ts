import { client } from '../apiClient'
import type {
  NotificationsResponse,
  DeliveryEventsQuery,
  DeliveryEventsResponse,
  NotificationSettingsResponse,
  NotificationSettingsUpdateRequest,
  TelegramSettingsResponse,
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
  }): Promise<TelegramSettingsResponse> {
    const res = await client.put<TelegramSettingsResponse>('/v1/telegram/settings', payload)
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
