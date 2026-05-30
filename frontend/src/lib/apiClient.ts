import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { authTokens } from './authTokens'
import { extractMissingPermission, toUserFacingErrorMessage } from './errorMessages'

const resolveApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_API_URL
  if (envUrl) return envUrl
  if (typeof window === 'undefined') return 'http://localhost:508'
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:508`
}

const resolveCollectorApiBaseUrl = () => {
  const envUrl = import.meta.env.VITE_TV_COLLECTOR_API_URL
  if (envUrl) return envUrl
  if (typeof window === 'undefined') return 'http://localhost:509'
  const { protocol, hostname } = window.location
  return `${protocol}//${hostname}:509`
}

export const API_BASE_URL = resolveApiBaseUrl()
export const TV_COLLECTOR_API_BASE_URL = resolveCollectorApiBaseUrl()
export const BACKTEST_TIMEOUT_MS = 180000

const HEALTHCHECK_TIMEOUT_MS = 2500

export const toAbsoluteApiUrl = (url: string) => {
  if (/^https?:\/\//i.test(url)) return url
  if (url.startsWith('/')) return `${API_BASE_URL}${url}`
  return `${API_BASE_URL}/${url}`
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  expires_in: number
}

export interface ApiErrorPayload {
  error: string
  message: string
  span?: { line: number; col: number }
  trace?: string[]
}

export interface ApiRateLimitHeaders {
  limit?: number
  remaining?: number
  reset?: number
  retryAfter?: number
}

export class ApiClientError extends Error {
  code?: string
  permission?: string
  status?: number
  span?: ApiErrorPayload['span']
  trace?: string[]
  rateLimit?: ApiRateLimitHeaders

  constructor(message: string) {
    super(message)
    this.name = 'ApiClientError'
  }
}

export type RequestOptions = {
  signal?: AbortSignal
}

export const client = axios.create({ baseURL: API_BASE_URL, timeout: 60000 })
export const collectorClient = axios.create({
  baseURL: TV_COLLECTOR_API_BASE_URL,
  timeout: 60000,
})

const requestLabel = (url?: string) => {
  if (!url) return 'Request'
  if (url.includes('/v1/compile')) return 'Compile request'
  if (url.includes('/v1/backtest')) return 'Backtest request'
  if (url.includes('/v1/realtime/')) return 'Realtime request'
  return 'Request'
}

const buildApiUnavailableMessage = (baseUrl: string, serviceLabel: string) =>
  `${serviceLabel} unreachable at ${baseUrl}. Check that the service is running and URL settings are correct.`

export const preflightApiHealth = async (options?: RequestOptions) => {
  try {
    await client.get('/health', { timeout: HEALTHCHECK_TIMEOUT_MS, signal: options?.signal })
  } catch (error) {
    const healthError = new ApiClientError(buildApiUnavailableMessage(API_BASE_URL, 'API'))
    healthError.code = 'API_UNREACHABLE'
    if (axios.isAxiosError(error)) {
      healthError.status = error.response?.status
    }
    throw healthError
  }
}

export const preflightCollectorHealth = async (options?: RequestOptions) => {
  try {
    await collectorClient.get('/health', {
      timeout: HEALTHCHECK_TIMEOUT_MS,
      signal: options?.signal,
    })
  } catch (error) {
    const healthError = new ApiClientError(
      buildApiUnavailableMessage(TV_COLLECTOR_API_BASE_URL, 'Collector API'),
    )
    healthError.code = 'COLLECTOR_API_UNREACHABLE'
    if (axios.isAxiosError(error)) {
      healthError.status = error.response?.status
    }
    throw healthError
  }
}

let refreshPromise: Promise<string | null> | null = null

const shouldSkipRefresh = (url?: string) => {
  if (!url) return false
  return (
    url.includes('/v1/auth/login') ||
    url.includes('/v1/auth/register') ||
    url.includes('/v1/auth/refresh') ||
    url.includes('/v1/auth/bootstrap/')
  )
}

const getTokenExpiry = (token: string): number | null => {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return typeof payload.exp === 'number' ? payload.exp : null
  } catch {
    return null
  }
}

const isTokenExpiringSoon = (token: string, bufferSecs = 60): boolean => {
  const exp = getTokenExpiry(token)
  if (!exp) return true
  return exp - Math.floor(Date.now() / 1000) < bufferSecs
}

export const refreshAccessToken = async (): Promise<string | null> => {
  const accessToken = authTokens.getAccessToken()
  if (accessToken && !isTokenExpiringSoon(accessToken)) {
    return accessToken
  }

  const refreshToken = authTokens.getRefreshToken()
  if (!refreshToken) {
    authTokens.clear()
    return null
  }

  if (!refreshPromise) {
    refreshPromise = client
      .post<AuthResponse>('/v1/auth/refresh', { refresh_token: refreshToken })
      .then((res) => {
        authTokens.setTokens(res.data.access_token, res.data.refresh_token)
        return res.data.access_token
      })
      .catch(() => {
        authTokens.clear()
        return null
      })
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

const isApiErrorPayload = (value: unknown): value is ApiErrorPayload => {
  if (!value || typeof value !== 'object') return false
  const payload = value as Record<string, unknown>
  return typeof payload.error === 'string' && typeof payload.message === 'string'
}

const parseHeaderNumber = (value: unknown): number | undefined => {
  if (Array.isArray(value)) {
    return parseHeaderNumber(value[0])
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined
  }
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}

const readHeader = (headers: Record<string, unknown> | undefined, name: string) => {
  if (!headers) return undefined
  return headers[name.toLowerCase()]
}

const parseRateLimitHeaders = (headers: Record<string, unknown> | undefined): ApiRateLimitHeaders | undefined => {
  if (!headers) return undefined
  const limit = parseHeaderNumber(readHeader(headers, 'ratelimit-limit'))
  const remaining = parseHeaderNumber(readHeader(headers, 'ratelimit-remaining'))
  const reset = parseHeaderNumber(readHeader(headers, 'ratelimit-reset'))
  const retryAfter = parseHeaderNumber(readHeader(headers, 'retry-after'))
  if (limit === undefined && remaining === undefined && reset === undefined && retryAfter === undefined) {
    return undefined
  }
  return { limit, remaining, reset, retryAfter }
}

const formatRateLimitMessage = (message: string, rateLimit?: ApiRateLimitHeaders) => {
  if (!rateLimit) return message
  const details: string[] = []
  if (rateLimit.retryAfter !== undefined) {
    details.push(`retry after ${rateLimit.retryAfter}s`)
  } else if (rateLimit.reset !== undefined) {
    details.push(`reset in ${rateLimit.reset}s`)
  }
  if (rateLimit.limit !== undefined) {
    const remaining = rateLimit.remaining ?? 0
    details.push(`limit ${rateLimit.limit}/s, remaining ${remaining}`)
  }
  if (details.length === 0) return message
  return `${message} (${details.join(', ')})`
}

const normalizeApiError = (
  error: AxiosError,
  baseUrl: string,
  serviceLabel: string,
): Error => {
  const response = error.response
  const rateLimit = parseRateLimitHeaders(response?.headers as Record<string, unknown> | undefined)
  const payload = response?.data
  const apiPayload = isApiErrorPayload(payload) ? payload : undefined
  const status = response?.status
  const requestName = requestLabel(error.config?.url)

  if (error.code === 'ERR_CANCELED') {
    const apiError = new ApiClientError(`${requestName} was canceled.`)
    apiError.code = 'REQUEST_CANCELED'
    apiError.status = status
    return apiError
  }

  if (error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')) {
    const apiError = new ApiClientError(
      `${requestName} timed out after 60s. ${serviceLabel} at ${baseUrl} did not respond in time.`
    )
    apiError.code = 'API_TIMEOUT'
    apiError.status = status
    apiError.rateLimit = rateLimit
    return apiError
  }

  if (apiPayload) {
    const missingPermission = extractMissingPermission(apiPayload.message)
    const formattedMessage =
      apiPayload.error === 'API_RATE_LIMIT'
        ? `API_RATE_LIMIT: ${formatRateLimitMessage(apiPayload.message, rateLimit)}`
        : toUserFacingErrorMessage(apiPayload.message) ?? apiPayload.message
    const apiError = new ApiClientError(formattedMessage)
    apiError.code = apiPayload.error
    apiError.permission = missingPermission ?? undefined
    apiError.status = status
    apiError.span = apiPayload.span
    apiError.trace = apiPayload.trace
    apiError.rateLimit = rateLimit
    return apiError
  }

  if (!response) {
    const apiError = new ApiClientError(buildApiUnavailableMessage(baseUrl, serviceLabel))
    apiError.code = 'API_UNREACHABLE'
    return apiError
  }

  if (status === 413) {
    const apiError = new ApiClientError(
      `${requestName} payload is too large for ${serviceLabel} limit at ${baseUrl}.`
    )
    apiError.code = 'API_PAYLOAD_TOO_LARGE'
    apiError.status = status
    return apiError
  }

  if (status) {
    const apiError = new ApiClientError(
      toUserFacingErrorMessage(error.message) || `Request failed (${status})`
    )
    apiError.status = status
    apiError.rateLimit = rateLimit
    return apiError
  }

  return new ApiClientError(error.message || 'Network error')
}

const attachAuthInterceptors = (
  instance: typeof client,
  baseUrl: string,
  serviceLabel: string,
) => {
  instance.interceptors.request.use((config) => {
    const token = authTokens.getAccessToken()
    if (token) {
      config.headers = config.headers ?? {}
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  })

  instance.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const response = error.response
      const config = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined
      if (
        response?.status === 401 &&
        config &&
        !config._retry &&
        !shouldSkipRefresh(config.url)
      ) {
        config._retry = true
        const newToken = await refreshAccessToken()
        if (newToken) {
          config.headers = config.headers ?? {}
          config.headers.Authorization = `Bearer ${newToken}`
          return instance(config)
        }
      }
      return Promise.reject(normalizeApiError(error, baseUrl, serviceLabel))
    }
  )
}

attachAuthInterceptors(client, API_BASE_URL, 'API')
attachAuthInterceptors(collectorClient, TV_COLLECTOR_API_BASE_URL, 'Collector API')
