export type ScriptOption = {
  id: string
  name: string
  kind?: string | null
  isPublic?: boolean
  is_public?: boolean
  code?: string
  version?: number
  created_at?: number
  updated_at?: number
}

export type ScriptSelectMeta = {
  importedFromLibrary?: boolean
  sourceScriptId?: string
}

export type ScriptKind = 'strategy' | 'indicator' | 'library' | 'other'
export type ScriptKindFilter = 'all' | Exclude<ScriptKind, 'other'>
export type ScriptQualityFilter = 'all' | 'cpu_gpu_parity'
export type ScriptSelectableKind = Exclude<ScriptKind, 'other'>
export type ScriptCatalogScope = 'my' | 'library'

export const SCRIPT_SEARCH_LIMIT = 200
export const COMPILE_DIAGNOSTICS_LIMIT = 30
export const SCRIPT_ROW_HEIGHT_COMPACT = 112
export const SCRIPT_ROW_HEIGHT_DIAGNOSTICS = 236
export const SCRIPT_ROW_HEIGHT_LIBRARY = 118

export const SCRIPT_KIND_FILTERS = [
  { id: 'all', label: 'All', resultLabel: 'scripts' },
  { id: 'strategy', label: 'Strategies', resultLabel: 'strategies' },
  { id: 'indicator', label: 'Indicators', resultLabel: 'indicators' },
  { id: 'library', label: 'Libraries', resultLabel: 'libraries' },
] satisfies Array<{ id: ScriptKindFilter; label: string; resultLabel: string }>

export const SCRIPT_QUALITY_FILTERS = [
  { id: 'all', label: 'Any quality' },
  { id: 'cpu_gpu_parity', label: 'CPU/GPU ready' },
] satisfies Array<{ id: ScriptQualityFilter; label: string }>

export const DEFAULT_ALLOWED_KINDS = ['strategy', 'indicator', 'library'] as const satisfies readonly ScriptSelectableKind[]

export const SCRIPT_KIND_LABELS: Record<ScriptKind, string> = {
  strategy: 'Strategy',
  indicator: 'Indicator',
  library: 'Library',
  other: 'Script',
}

export const normalizeScriptKind = (kind: string | null | undefined): ScriptKind => {
  const value = kind?.trim().toLowerCase()
  if (value === 'strategy' || value === 'indicator' || value === 'library') return value
  return 'other'
}

export const normalizeKindFilter = (
  filter: ScriptKindFilter,
  allowedKinds: ScriptSelectableKind[],
): ScriptKindFilter => {
  if (filter !== 'all' && allowedKinds.includes(filter)) return filter
  return allowedKinds.length === 1 ? allowedKinds[0] : 'all'
}

const SCRIPT_ROW_OVERSCAN = 6

export type VirtualScriptWindow = {
  items: ScriptOption[]
  startIndex: number
  endIndex: number
  paddingTop: number
  paddingBottom: number
}

export const buildVirtualScriptWindow = ({
  items,
  rowHeight,
  scrollTop,
  viewportHeight,
}: {
  items: ScriptOption[]
  rowHeight: number
  scrollTop: number
  viewportHeight: number
}): VirtualScriptWindow => {
  const visibleCount = viewportHeight > 0 ? Math.ceil(viewportHeight / rowHeight) : 8
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - SCRIPT_ROW_OVERSCAN)
  const endIndex = Math.min(
    items.length,
    startIndex + visibleCount + SCRIPT_ROW_OVERSCAN * 2,
  )
  return {
    items: items.slice(startIndex, endIndex),
    startIndex,
    endIndex,
    paddingTop: startIndex * rowHeight,
    paddingBottom: Math.max(0, (items.length - endIndex) * rowHeight),
  }
}
