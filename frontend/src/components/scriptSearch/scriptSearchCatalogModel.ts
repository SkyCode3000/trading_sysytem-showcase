import type { StrategyScoutGroup } from '../../lib/api'
import {
  SCRIPT_KIND_FILTERS,
  normalizeScriptKind,
  type ScriptCatalogScope,
  type ScriptKindFilter,
  type ScriptOption,
  type ScriptSelectableKind,
} from './scriptSearchModel'

export const buildScriptOptions = ({
  catalogScope,
  isLoadingScripts,
  normalizedQuery,
  recentScripts,
  remoteScripts,
  scripts,
  useRemoteScripts,
}: {
  catalogScope: ScriptCatalogScope
  isLoadingScripts: boolean
  normalizedQuery: string
  recentScripts: ScriptOption[]
  remoteScripts: ScriptOption[]
  scripts: ScriptOption[]
  useRemoteScripts: boolean
}) => {
  if (catalogScope === 'library') {
    return remoteScripts
  }

  const byId = new Map<string, ScriptOption>()

  const source =
    useRemoteScripts || remoteScripts.length > 0 || normalizedQuery || isLoadingScripts
      ? [...scripts, ...remoteScripts]
      : scripts
  for (const script of source) {
    byId.set(script.id, script)
  }
  for (const script of recentScripts) {
    byId.set(script.id, script)
  }
  return Array.from(byId.values())
}

export const buildKindCounts = (
  scripts: ScriptOption[],
): Record<ScriptKindFilter, number> => {
  const counts: Record<ScriptKindFilter, number> = {
    all: scripts.length,
    strategy: 0,
    indicator: 0,
    library: 0,
  }
  for (const script of scripts) {
    const scriptKind = normalizeScriptKind(script.kind)
    if (scriptKind === 'strategy' || scriptKind === 'indicator' || scriptKind === 'library') {
      counts[scriptKind] += 1
    }
  }
  return counts
}

export const buildLibraryGroupByScriptId = (libraryGroups: StrategyScoutGroup[]) => {
  const groupByScriptId = new Map<string, StrategyScoutGroup>()
  for (const group of libraryGroups) {
    groupByScriptId.set(group.representative_script_id, group)
    for (const script of group.sample_scripts) {
      groupByScriptId.set(script.script_id, group)
    }
  }
  return groupByScriptId
}

export const filterVisibleScripts = ({
  activeScriptId,
  catalogScope,
  kindFilter,
  normalizedQuery,
  recentRank,
  scripts,
  selectedLibraryGroup,
}: {
  activeScriptId: string | null
  catalogScope: ScriptCatalogScope
  kindFilter: ScriptKindFilter
  normalizedQuery: string
  recentRank: Map<string, number>
  scripts: ScriptOption[]
  selectedLibraryGroup: StrategyScoutGroup | null
}) => {
  const filtered = scripts.filter((script) => {
    const matchesQuery = !normalizedQuery || script.name.toLowerCase().includes(normalizedQuery)
    const matchesKind =
      kindFilter === 'all' || normalizeScriptKind(script.kind) === kindFilter
    const matchesLibraryGroup =
      catalogScope !== 'library' ||
      !selectedLibraryGroup ||
      script.id === selectedLibraryGroup.representative_script_id ||
      selectedLibraryGroup.sample_scripts.some((sample) => sample.script_id === script.id)
    return matchesQuery && matchesKind && matchesLibraryGroup
  })

  return filtered.sort((left, right) => {
    const leftIsCurrent = left.id === activeScriptId
    const rightIsCurrent = right.id === activeScriptId
    if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1

    const leftRecent = recentRank.get(left.id) ?? Number.MAX_SAFE_INTEGER
    const rightRecent = recentRank.get(right.id) ?? Number.MAX_SAFE_INTEGER
    if (leftRecent !== rightRecent) return leftRecent - rightRecent

    return left.name.localeCompare(right.name)
  })
}

export const getScriptResultLabel = (kindFilter: ScriptKindFilter) =>
  SCRIPT_KIND_FILTERS.find((filter) => filter.id === kindFilter)?.resultLabel ?? 'scripts'

export const countCatalogScripts = ({
  allowedKindSet,
  allowedScriptOptions,
  catalogScope,
  normalizedQuery,
  scripts,
}: {
  allowedKindSet: ReadonlySet<ScriptSelectableKind>
  allowedScriptOptions: ScriptOption[]
  catalogScope: ScriptCatalogScope
  normalizedQuery: string
  scripts: ScriptOption[]
}) => {
  if (catalogScope === 'library' || normalizedQuery) {
    return allowedScriptOptions.length
  }

  const localCount = scripts.filter((script) => {
    const kind = normalizeScriptKind(script.kind)
    return kind !== 'other' && allowedKindSet.has(kind)
  }).length
  return Math.max(localCount, allowedScriptOptions.length)
}
