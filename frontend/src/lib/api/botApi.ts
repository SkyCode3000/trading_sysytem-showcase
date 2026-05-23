import { client } from '../apiClient'
import type {
  BotFillRecord,
  BotLogRecord,
  BotOrderRecord,
  BotPositionActionResponse,
  BotResponse,
} from '../apiTypes'

export const botApi = {
  async listBots(): Promise<BotResponse[]> {
    const res = await client.get<BotResponse[]>('/v1/bots')
    return res.data
  },

  async createBot(request: {
    script_id?: string | null
    symbol: string
    timeframe: string
    mode?: string
    config?: Record<string, unknown>
  }): Promise<BotResponse> {
    const res = await client.post<BotResponse>('/v1/bots', request)
    return res.data
  },

  async startBot(id: string): Promise<void> {
    await client.post(`/v1/bots/${id}/start`)
  },

  async stopBot(id: string): Promise<void> {
    await client.post(`/v1/bots/${id}/stop`)
  },

  async deleteBot(id: string): Promise<void> {
    await client.delete(`/v1/bots/${id}`)
  },

  async listBotOrders(
    id: string,
    options: number | { limit?: number; since?: number; before?: number } = 100,
  ): Promise<BotOrderRecord[]> {
    const params = new URLSearchParams()
    if (typeof options === 'number') {
      params.set('limit', options.toString())
    } else {
      params.set('limit', (options.limit ?? 100).toString())
      if (options.since !== undefined) params.set('since', options.since.toString())
      if (options.before !== undefined) params.set('before', options.before.toString())
    }
    const res = await client.get<BotOrderRecord[]>(`/v1/bots/${id}/orders?${params.toString()}`)
    return res.data
  },

  async listBotFills(
    id: string,
    options: number | { limit?: number; since?: number; before?: number } = 100,
  ): Promise<BotFillRecord[]> {
    const params = new URLSearchParams()
    if (typeof options === 'number') {
      params.set('limit', options.toString())
    } else {
      params.set('limit', (options.limit ?? 100).toString())
      if (options.since !== undefined) params.set('since', options.since.toString())
      if (options.before !== undefined) params.set('before', options.before.toString())
    }
    const res = await client.get<BotFillRecord[]>(`/v1/bots/${id}/fills?${params.toString()}`)
    return res.data
  },

  async listBotLogs(id: string, limit = 200, before?: number): Promise<BotLogRecord[]> {
    const params = new URLSearchParams()
    params.set('limit', limit.toString())
    if (before) params.set('before', before.toString())
    const res = await client.get<BotLogRecord[]>(`/v1/bots/${id}/logs?${params.toString()}`)
    return res.data
  },

  async cancelBotOrder(id: string, orderId: string): Promise<BotOrderRecord> {
    const res = await client.post<BotOrderRecord>(`/v1/bots/${id}/orders/${orderId}/cancel`)
    return res.data
  },

  async modifyBotOrder(
    id: string,
    orderId: string,
    request: { price?: number; stop_price?: number }
  ): Promise<BotOrderRecord> {
    const res = await client.patch<BotOrderRecord>(`/v1/bots/${id}/orders/${orderId}`, request)
    return res.data
  },

  async closeBotPosition(id: string): Promise<BotPositionActionResponse> {
    const res = await client.post<BotPositionActionResponse>(`/v1/bots/${id}/positions/close`)
    return res.data
  },
}
