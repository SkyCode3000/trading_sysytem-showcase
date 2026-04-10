import { api, type ScriptResponse, type ScriptSummaryResponse } from './api'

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

export type StrategyListItem = SavedScriptListItem

let scriptsCache: ScriptSummaryResponse[] | null = null
let scriptsFetchedAt = 0
let scriptsInFlight: Promise<ScriptSummaryResponse[]> | null = null
const fullScriptCache = new Map<string, ScriptResponse>()

const cloneScriptSummary = (script: ScriptSummaryResponse): ScriptSummaryResponse => ({ ...script })

const cloneScriptResponse = (script: ScriptResponse): ScriptResponse => ({ ...script })

const cloneScriptSummaries = (scripts: ScriptSummaryResponse[]) =>
  scripts.map(cloneScriptSummary)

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

export const toStrategyListItem = toScriptListItem
export const toStrategyListItems = toScriptListItems

export const peekCachedScripts = (): ScriptSummaryResponse[] | null =>
  scriptsCache ? cloneScriptSummaries(scriptsCache) : null

export const peekCachedStrategies = peekCachedScripts

export const getCachedScript = (id: string): ScriptResponse | null => {
  const cached = fullScriptCache.get(id)
  return cached ? cloneScriptResponse(cached) : null
}

export const loadScripts = async (
  options: { maxAgeMs?: number; force?: boolean } = {},
): Promise<ScriptSummaryResponse[]> => {
  const { maxAgeMs = 0, force = false } = options
  const now = Date.now()
  if (!force && scriptsCache && scriptsFetchedAt > 0 && now - scriptsFetchedAt <= maxAgeMs) {
    return cloneScriptSummaries(scriptsCache)
  }

  if (!force && scriptsInFlight) {
    return scriptsInFlight.then(cloneScriptSummaries)
  }

  scriptsInFlight = api
    .listScripts()
    .then((scripts) => {
      scriptsCache = cloneScriptSummaries(scripts)
      scriptsFetchedAt = Date.now()
      return cloneScriptSummaries(scriptsCache)
    })
    .finally(() => {
      scriptsInFlight = null
    })

  return scriptsInFlight.then(cloneScriptSummaries)
}

export const loadStrategies = loadScripts

export const upsertCachedScript = (script: ScriptResponse): ScriptSummaryResponse[] => {
  fullScriptCache.set(script.id, cloneScriptResponse(script))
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

export const upsertCachedStrategy = upsertCachedScript

export const loadScript = async (id: string): Promise<ScriptResponse> => {
  const cached = fullScriptCache.get(id)
  if (cached) {
    return cloneScriptResponse(cached)
  }

  const script = await api.getScript(id)
  upsertCachedScript(script)
  return cloneScriptResponse(script)
}

export const loadStrategy = loadScript
