import {
  API_BASE_URL,
  client,
  preflightCollectorHealth,
  toAbsoluteApiUrl,
  type RequestOptions,
} from '../apiClient'
import { collectorClient } from '../apiClient'
import type {
  TradingViewCollectorConfig,
  TradingViewCollectorServiceStatusResponse,
  TradingViewCollectorStatusResponse,
  TradingViewCommentsResponse,
  TradingViewIgnoredAttemptsResponse,
  TradingViewImportArtifactKind,
  TradingViewImportResponse,
  TradingViewImportsResponse,
  TradingViewRecheckImportsResponse,
  TradingViewRunStatusResponse,
  TradingViewSearchResponse,
} from '../apiTypes'

const TRADINGVIEW_PREVIEW_CACHE_BUST = '20260514-preview-theme'

type TradingViewPreviewVariant = 'original' | 'themed'

export const tradingViewApi = {
  tradingviewPreviewUrl(
    sourceUrl?: string | null,
    options: { variant?: TradingViewPreviewVariant } = {},
  ): string | null {
    if (!sourceUrl) return null
    const variant = options.variant === 'themed' ? 'themed' : null
    if (sourceUrl.includes('/v1/tradingview/preview?')) {
      const url = new URL(toAbsoluteApiUrl(sourceUrl))
      url.searchParams.set('v', TRADINGVIEW_PREVIEW_CACHE_BUST)
      if (variant) {
        url.searchParams.set('variant', variant)
      } else {
        url.searchParams.delete('variant')
      }
      return url.toString()
    }
    const params = new URLSearchParams({
      url: sourceUrl,
      v: TRADINGVIEW_PREVIEW_CACHE_BUST,
    })
    if (variant) params.set('variant', variant)
    return `${API_BASE_URL}/v1/tradingview/preview?${params.toString()}`
  },

  async tradingviewCollectorHealth(options?: RequestOptions): Promise<void> {
    await preflightCollectorHealth(options)
  },

  async tradingviewSearch(request: {
    query?: string
    search_url?: string
    pages?: number
    limit?: number
    script_type?: 'strategy' | 'indicator' | 'library' | 'all'
    sort?: 'default' | 'recent'
    preview_variant?: TradingViewPreviewVariant
  }): Promise<TradingViewSearchResponse> {
    const res = await client.post<TradingViewSearchResponse>('/v1/tradingview/search', request)
    return res.data
  },

  async tradingviewImport(request: {
    detail_url: string
    search_item?: Record<string, unknown>
  }): Promise<TradingViewImportResponse> {
    const res = await client.post<TradingViewImportResponse>('/v1/tradingview/import', request)
    return res.data
  },

  async tradingviewListImports(): Promise<TradingViewImportsResponse> {
    const res = await client.get<TradingViewImportsResponse>('/v1/tradingview/imports')
    return res.data
  },

  async tradingviewListImportUpdates(updatedAfterMs: number): Promise<TradingViewImportsResponse> {
    const res = await client.get<TradingViewImportsResponse>(
      '/v1/tradingview/imports/updates',
      {
        params: {
          updated_after_ms: updatedAfterMs,
        },
      },
    )
    return res.data
  },

  async tradingviewListIgnoredAttempts(): Promise<TradingViewIgnoredAttemptsResponse> {
    const res = await client.get<TradingViewIgnoredAttemptsResponse>(
      '/v1/tradingview/ignored'
    )
    return res.data
  },

  async tradingviewFetchImportArtifact(
    scriptId: string,
    kind: TradingViewImportArtifactKind
  ): Promise<{ blob: Blob; fileName: string | null; contentType: string | null }> {
    const res = await client.get(
      `/v1/tradingview/imports/${scriptId}/artifacts/${kind}`,
      { responseType: 'blob' }
    )
    const disposition = typeof res.headers['content-disposition'] === 'string'
      ? res.headers['content-disposition']
      : null
    const fileNameMatch = disposition?.match(/filename="?([^";]+)"?/)
    return {
      blob: res.data as Blob,
      fileName: fileNameMatch?.[1] ?? null,
      contentType: typeof res.headers['content-type'] === 'string' ? res.headers['content-type'] : null,
    }
  },

  async tradingviewCollectorStatus(updatedAfterMs?: number | null): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.get<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/status',
      updatedAfterMs && Number.isFinite(updatedAfterMs)
        ? {
            params: {
              updated_after_ms: updatedAfterMs,
            },
          }
        : undefined,
    )
    return res.data
  },

  async tradingviewCollectorServiceStatus(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.get<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/status'
    )
    return res.data
  },

  async tradingviewRunStatus(): Promise<TradingViewRunStatusResponse> {
    const res = await client.get<TradingViewRunStatusResponse>('/v1/tradingview/run/status')
    return res.data
  },

  async tradingviewStartRun(request: {
    script_id: string
    symbol?: string
    timeframe?: string
    allow_login?: boolean
    require_auth?: boolean
    force_capture?: boolean
    max_symbol_attempts?: number
  }): Promise<TradingViewRunStatusResponse> {
    const res = await client.post<TradingViewRunStatusResponse>('/v1/tradingview/run/start', request)
    return res.data
  },

  async tradingviewStopRun(): Promise<TradingViewRunStatusResponse> {
    const res = await client.post<TradingViewRunStatusResponse>('/v1/tradingview/run/stop')
    return res.data
  },

  async tradingviewStartCollector(request: Partial<TradingViewCollectorConfig> = {}): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.post<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/start',
      request
    )
    return res.data
  },

  async tradingviewStartCollectorService(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.post<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/start'
    )
    return res.data
  },

  async tradingviewStopCollector(): Promise<TradingViewCollectorStatusResponse> {
    const res = await collectorClient.post<TradingViewCollectorStatusResponse>(
      '/v1/tradingview/collector/stop'
    )
    return res.data
  },

  async tradingviewStopCollectorService(): Promise<TradingViewCollectorServiceStatusResponse> {
    const res = await client.post<TradingViewCollectorServiceStatusResponse>(
      '/v1/tradingview/collector-service/stop'
    )
    return res.data
  },

  async tradingviewRecheckImports(request: {
    scope?: 'all' | 'incorrect' | 'pending'
    script_type?: 'strategy' | 'indicator' | 'library' | 'all'
    limit?: number
    concurrency?: number
  } = {}): Promise<TradingViewRecheckImportsResponse> {
    const res = await client.post<TradingViewRecheckImportsResponse>(
      '/v1/tradingview/imports/recheck',
      request
    )
    return res.data
  },

  async tradingviewListImportComments(scriptId: string): Promise<TradingViewCommentsResponse> {
    const res = await client.get<TradingViewCommentsResponse>(
      `/v1/tradingview/imports/${scriptId}/comments`
    )
    return res.data
  },
}
