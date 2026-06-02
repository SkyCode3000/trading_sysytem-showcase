import type { StrategyControlSnapshot } from '../../../lib/api'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'

export type StrategyHubTone = 'good' | 'warn' | 'bad' | 'running' | 'neutral'

export const STRATEGY_LIMIT = 200
export const PASSPORT_STATUS_LIMIT = 80

export const toneClassName: Record<StrategyHubTone, string> = {
  good: 'border-[hsl(var(--tv-green)/0.30)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
  warn: 'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.10)] text-[hsl(var(--tv-amber))]',
  bad: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.10)] text-destructive',
  running: 'border-[hsl(var(--primary)/0.30)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]',
  neutral: 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
}

export const passportTone = (state?: string | null): StrategyHubTone => {
  if (!state) return 'neutral'
  if (state === 'ready_for_paper' || state === 'ready_to_connect' || state === 'running') {
    return 'good'
  }
  if (state === 'blocked' || state === 'stop_required' || state === 'degrading') return 'bad'
  if (state === 'preparing' || state === 'scan_running' || state === 'optimizing') return 'running'
  return 'warn'
}

export const decisionTone = (state?: string | null): StrategyHubTone => {
  if (!state) return 'neutral'
  if (state === 'ready' || state === 'running') return 'good'
  if (state === 'blocked' || state === 'stop_required') return 'bad'
  if (state === 'preparing' || state === 'optimizing') return 'running'
  return 'warn'
}

export const riskTone = (risk?: string | null): StrategyHubTone => {
  if (risk === 'low') return 'good'
  if (risk === 'medium') return 'warn'
  if (risk === 'high') return 'bad'
  return 'neutral'
}

export const stageTone = (status?: string | null): StrategyHubTone => {
  if (status === 'passed' || status === 'running') return 'good'
  if (status === 'current') return 'running'
  if (status === 'blocked') return 'bad'
  if (status === 'locked') return 'warn'
  return 'neutral'
}

export const formatPercent = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : '-'

export const formatCount = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '-'

export const formatRelativeTime = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-'
  const diffMs = Date.now() - value
  if (diffMs < 60_000) return 'now'
  if (diffMs < 3_600_000) return `${Math.max(1, Math.round(diffMs / 60_000))}m`
  if (diffMs < 86_400_000) return `${Math.round(diffMs / 3_600_000)}h`
  return `${Math.round(diffMs / 86_400_000)}d`
}

export const scriptMatchesQuery = (script: SavedScriptListItem, query: string) => {
  if (!query) return true
  const haystack = `${script.name} ${script.kind} ${script.id}`.toLowerCase()
  return haystack.includes(query)
}

export const normalizeCachedScript = (script: {
  id: string
  name: string
  code?: string
  kind?: string
  isPublic?: boolean
  version?: number
  createdAt: number
  updatedAt: number
}): SavedScriptListItem => ({
  id: script.id,
  name: script.name,
  code: script.code,
  kind: script.kind ?? 'strategy',
  isPublic: script.isPublic ?? false,
  version: script.version ?? 0,
  createdAt: script.createdAt,
  updatedAt: script.updatedAt,
})

const areScriptsEqual = (
  left: SavedScriptListItem,
  right: SavedScriptListItem,
) =>
  left.id === right.id &&
  left.name === right.name &&
  left.code === right.code &&
  left.kind === right.kind &&
  left.isPublic === right.isPublic &&
  left.version === right.version &&
  left.createdAt === right.createdAt &&
  left.updatedAt === right.updatedAt

export const mergeStrategyScriptLists = (
  current: SavedScriptListItem[],
  incoming: SavedScriptListItem[],
): SavedScriptListItem[] => {
  const incomingStrategies = incoming.filter((script) => script.kind === 'strategy')
  if (incomingStrategies.length === 0) return current

  const incomingById = new Map(incomingStrategies.map((script) => [script.id, script]))
  const currentIds = new Set(current.map((script) => script.id))
  let changed = false

  const merged = current.map((script) => {
    const incomingScript = incomingById.get(script.id)
    if (!incomingScript) return script

    const nextScript = {
      ...script,
      ...incomingScript,
      code: incomingScript.code ?? script.code,
    }
    if (!areScriptsEqual(script, nextScript)) {
      changed = true
    }
    return nextScript
  })

  for (const script of incomingStrategies) {
    if (currentIds.has(script.id)) continue
    merged.push(script)
    changed = true
  }

  return changed ? merged : current
}

export const summarizeHub = (snapshots: StrategyControlSnapshot[]) => {
  const ready = snapshots.filter((item) =>
    ['ready', 'running'].includes(item.decision.state)
  ).length
  const blocked = snapshots.filter((item) =>
    ['blocked', 'stop_required'].includes(item.decision.state)
  ).length
  const runningBots = snapshots.reduce(
    (sum, item) => sum + item.bots.filter((bot) => bot.status === 'running').length,
    0,
  )
  const activeScans = snapshots.filter((item) =>
    ['queued', 'running', 'pending'].includes(item.latest_optimizer_run?.status ?? '')
  ).length
  return { activeScans, blocked, ready, runningBots }
}
