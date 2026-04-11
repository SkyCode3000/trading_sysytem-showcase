import { client, type RequestOptions } from '../apiClient'
import type {
  DataResponse,
  MarketTick,
  SymbolMarketStatsResponse,
  SymbolsResponse,
  TimeframesResponse,
} from '../apiTypes'

export const marketApi = {
  async getSymbols(): Promise<SymbolsResponse> {
    const res = await client.get<SymbolsResponse>('/v1/symbols')
    return res.data
  },

  async getSymbolMarketStats(): Promise<SymbolMarketStatsResponse> {
    const res = await client.get<SymbolMarketStatsResponse>('/v1/symbols/market-stats')
    return res.data
  },

  async getTimeframes(): Promise<TimeframesResponse> {
    const res = await client.get<TimeframesResponse>('/v1/timeframes')
    return res.data
  },

  async getData(
    symbol: string,
    timeframe: string,
    startTime?: number,
    endTime?: number,
    limit = 1000,
    options?: RequestOptions
  ): Promise<DataResponse> {
    const params = new URLSearchParams()
    if (startTime) params.set('startTime', startTime.toString())
    if (endTime) params.set('endTime', endTime.toString())
    params.set('limit', limit.toString())

    const res = await client.get<DataResponse>(
      `/v1/data/${symbol}/${timeframe}?${params.toString()}`,
      {
        signal: options?.signal,
      }
    )
    return res.data
  },

  async getMarketTicks(
    symbol: string,
    startTime?: number,
    endTime?: number,
    limit?: number
  ): Promise<{ symbol: string; ticks: MarketTick[] }> {
    const params = new URLSearchParams()
    if (startTime) params.set('startTime', startTime.toString())
    if (endTime) params.set('endTime', endTime.toString())
    if (limit) params.set('limit', limit.toString())
    const res = await client.get<{ symbol: string; ticks: MarketTick[] }>(
      `/v1/market/ticks/${symbol}?${params.toString()}`
    )
    return res.data
  },
}
