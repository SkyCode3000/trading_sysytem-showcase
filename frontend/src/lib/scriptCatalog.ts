import { api, type ScriptResponse, type ScriptSummaryResponse } from './api'

export type ScriptCatalogScope = 'my' | 'library' | 'visible'

export type SavedScriptListItem = {
  id: string
  name: string
  code?: string
  kind: string
  isPublic: boolean
  version: number
  createdAt: number
  updatedAt: number
}

let scriptsCache: ScriptSummaryResponse[] | null = null
let scriptsFetchedAt = 0
let scriptsInFlight: Promise<ScriptSummaryResponse[]> | null = null
const fullScriptCache = new Map<string, ScriptResponse>()
const scriptSummaryCache = new Map<string, ScriptSummaryResponse>()

const cloneScriptSummary = (script: ScriptSummaryResponse): ScriptSummaryResponse => ({ ...script })

const cloneScriptResponse = (script: ScriptResponse): ScriptResponse => ({ ...script })

const cloneScriptSummaries = (scripts: ScriptSummaryResponse[]) =>
  scripts.map(cloneScriptSummary)

const rememberScriptSummaries = (scripts: ScriptSummaryResponse[]) => {
  for (const script of scripts) {
    scriptSummaryCache.set(script.id, cloneScriptSummary(script))
  }
}

const toSummary = (script: ScriptSummaryResponse | ScriptResponse): ScriptSummaryResponse => ({
  id: script.id,
  name: script.name,
  kind: script.kind,
  is_public: script.is_public,
  version: script.version,
  created_at: script.created_at,
  updated_at: script.updated_at,
})

export const toScriptListItem = (
  script: ScriptSummaryResponse | ScriptResponse,
): SavedScriptListItem => {
  const cachedFull = fullScriptCache.get(script.id)
  return {
    id: script.id,
    name: script.name,
    code: 'code' in script ? script.code : cachedFull?.code,
    kind: script.kind,
    isPublic: script.is_public,
    version: script.version,
    createdAt: script.created_at,
    updatedAt: script.updated_at,
  }
}

export const toScriptListItems = (
  scripts: Array<ScriptSummaryResponse | ScriptResponse>,
): SavedScriptListItem[] => scripts.map((script) => toScriptListItem(script))

export const peekCachedScripts = (): ScriptSummaryResponse[] | null =>
  scriptsCache ? cloneScriptSummaries(scriptsCache) : null

export const getCachedScriptSummary = (id: string): ScriptSummaryResponse | null => {
  const cached = scriptSummaryCache.get(id)
  return cached ? cloneScriptSummary(cached) : null
}

export const getCachedScript = (id: string): ScriptResponse | null => {
  const cached = fullScriptCache.get(id)
  return cached ? cloneScriptResponse(cached) : null
}

export const loadScripts = async (
  options: {
    kind?: 'strategy' | 'indicator' | 'library'
    maxAgeMs?: number
    force?: boolean
    limit?: number
    offset?: number
    quality?: 'cpu_gpu_parity'
    query?: string
    scope?: ScriptCatalogScope
  } = {},
): Promise<ScriptSummaryResponse[]> => {
  const { maxAgeMs = 0, force = false, kind, limit, offset, quality, query, scope = 'my' } = options
  const now = Date.now()
  const scoped =
    scope !== 'my' ||
    kind !== undefined ||
    limit !== undefined ||
    offset !== undefined ||
    quality !== undefined ||
    Boolean(query?.trim())
  if (!scoped && !force && scriptsCache && scriptsFetchedAt > 0 && now - scriptsFetchedAt <= maxAgeMs) {
    return cloneScriptSummaries(scriptsCache)
  }

  if (!scoped && !force && scriptsInFlight) {
    return scriptsInFlight.then(cloneScriptSummaries)
  }

  const request = api
    .listScripts({ kind, limit, offset, quality, query, scope })
    .then((scripts) => {
      rememberScriptSummaries(scripts)
      if (scope === 'my' && !kind && !query?.trim() && (offset ?? 0) === 0) {
        scriptsCache = cloneScriptSummaries(scripts)
      }
      scriptsFetchedAt = Date.now()
      return cloneScriptSummaries(scripts)
    })

  if (scoped || force) {
    return request
  }

  scriptsInFlight = request.finally(() => {
    scriptsInFlight = null
  })

  return scriptsInFlight.then(cloneScriptSummaries)
}

export const searchScripts = async (options: {
  kind?: 'strategy' | 'indicator' | 'library'
  query?: string
  limit?: number
  offset?: number
  quality?: 'cpu_gpu_parity'
  scope?: ScriptCatalogScope
} = {}): Promise<ScriptSummaryResponse[]> => {
  const scripts = await api.listScripts(options)
  rememberScriptSummaries(scripts)
  return cloneScriptSummaries(scripts)
}

export const loadScriptsByIds = async (
  ids: string[],
  options: { scope?: ScriptCatalogScope } = {},
): Promise<ScriptSummaryResponse[]> => {
  const uniqueIds = Array.from(new Set(ids.filter((id) => id.trim().length > 0)))
  if (uniqueIds.length === 0) return []
  const scope = options.scope ?? 'visible'

  const cached = uniqueIds
    .map((id) => scriptSummaryCache.get(id) ?? null)
    .filter((script): script is ScriptSummaryResponse => Boolean(script))
  if (cached.length === uniqueIds.length) {
    return cloneScriptSummaries(cached)
  }

  const missingIds = uniqueIds.filter((id) => !scriptSummaryCache.has(id))
  const fetched = await api.listScripts({ ids: missingIds, scope })
  rememberScriptSummaries(fetched)
  return uniqueIds
    .map((id) => scriptSummaryCache.get(id) ?? null)
    .filter((script): script is ScriptSummaryResponse => Boolean(script))
    .map(cloneScriptSummary)
}

export const upsertCachedScript = (script: ScriptResponse): ScriptSummaryResponse[] => {
  fullScriptCache.set(script.id, cloneScriptResponse(script))
  scriptSummaryCache.set(script.id, toSummary(script))
  const next = cloneScriptSummaries(scriptsCache ?? [])
  const summary = toSummary(script)
  const index = next.findIndex((item) => item.id === script.id)
  if (index >= 0) {
    next[index] = summary
  } else {
    next.unshift(summary)
  }
  scriptsCache = next
  scriptsFetchedAt = Date.now()
  return cloneScriptSummaries(next)
}

export const loadScript = async (id: string): Promise<ScriptResponse> => {
  const cached = fullScriptCache.get(id)
  if (cached) {
    return cloneScriptResponse(cached)
  }

  const script = await api.getScript(id)
  upsertCachedScript(script)
  return cloneScriptResponse(script)
}
