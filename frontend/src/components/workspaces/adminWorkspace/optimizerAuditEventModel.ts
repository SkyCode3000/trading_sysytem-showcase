import type { UserActionEvent } from '../../../lib/apiTypes'

export interface OptimizerAuditParameter {
  id: string
  value: string
}

export interface OptimizerAuditDetails {
  actionLabel: string
  name?: string
  runId?: string
  sourceRunId?: string
  statusBefore?: string
  triggerSource?: string
  resumeFromCheckpoint: boolean
  scriptId?: string
  symbolsLabel: string
  timeframesLabel: string
  rangeLabel: string
  executionMode?: string
  sortBy?: string
  topK?: number
  codeHash?: string
  codeLength?: number
  parameterTotal: number
  parameters: OptimizerAuditParameter[]
  adaptive: OptimizerAuditParameter[]
}

const optimizerAuditActions = new Set([
  'optimizer.scan.started',
  'optimizer.scan.repeated',
  'optimizer.scan.cancel_requested',
])

const dateRangeFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function buildOptimizerAuditDetails(event: Pick<UserActionEvent, 'action' | 'category' | 'metadata'>) {
  if (event.category !== 'optimizer' || !optimizerAuditActions.has(event.action)) return null
  const metadata = isRecord(event.metadata) ? event.metadata : {}
  const payload = isRecord(metadata.payload) ? metadata.payload : {}
  const summary = isRecord(metadata.request_summary) ? metadata.request_summary : {}
  const paramOverrides = isRecord(payload.param_overrides) ? payload.param_overrides : null
  const parameters = paramOverrides
    ? Object.entries(paramOverrides).map(([id, value]) => ({ id, value: formatParamOverride(value) }))
    : []
  const parameterTotal = parameters.length || readNumber(summary.param_count) || 0
  const adaptive = buildAdaptiveRows(payload)

  return {
    actionLabel: actionLabel(event.action),
    name: readString(metadata.name),
    runId: readString(metadata.run_id),
    sourceRunId: readString(metadata.source_run_id),
    statusBefore: readString(metadata.status_before),
    triggerSource: readString(metadata.trigger_source),
    resumeFromCheckpoint: readBoolean(metadata.resume_from_checkpoint) ?? false,
    scriptId: readString(payload.script_id),
    symbolsLabel: formatList(readStringArray(payload.symbols) ?? readStringArray(summary.symbols), 'No symbols'),
    timeframesLabel: formatList(
      readStringArray(payload.timeframes) ?? readStringArray(summary.timeframes),
      'No timeframes',
    ),
    rangeLabel: formatRange(payload.range, payload.lookback) ?? formatRange(summary.range, summary.lookback) ?? 'Open range',
    executionMode: readString(payload.execution_mode) ?? readString(summary.execution_mode),
    sortBy: readString(payload.sort_by) ?? readString(summary.sort_by),
    topK: readNumber(payload.top_k) ?? readNumber(summary.top_k),
    codeHash: readString(payload.code_hash),
    codeLength: readNumber(payload.code_length),
    parameterTotal,
    parameters,
    adaptive,
  } satisfies OptimizerAuditDetails
}

function actionLabel(action: string) {
  if (action === 'optimizer.scan.repeated') return 'Scan repeated'
  if (action === 'optimizer.scan.cancel_requested') return 'Cancel requested'
  return 'Scan started'
}

function buildAdaptiveRows(payload: Record<string, unknown>): OptimizerAuditParameter[] {
  const rows: OptimizerAuditParameter[] = []
  addNumberRow(rows, 'Max evals', payload.adaptive_max_evals)
  addNumberRow(rows, 'Scout evals', payload.adaptive_scout_evals)
  addNumberRow(rows, 'Seed', payload.adaptive_seed)
  addStringRow(rows, 'Quality', payload.adaptive_quality)
  const profile = isRecord(payload.adaptive_profile) ? payload.adaptive_profile : null
  if (profile) {
    addNumberRow(rows, 'Profile version', profile.version)
    addNumberRow(rows, 'Profile combinations', profile.total_input_combinations)
    const topRegions = Array.isArray(profile.top_regions) ? profile.top_regions.length : null
    const parameters = Array.isArray(profile.parameters) ? profile.parameters.length : null
    if (topRegions !== null) rows.push({ id: 'Profile regions', value: formatNumber(topRegions) })
    if (parameters !== null) rows.push({ id: 'Profile parameters', value: formatNumber(parameters) })
  }
  return rows
}

function addNumberRow(rows: OptimizerAuditParameter[], id: string, value: unknown) {
  const number = readNumber(value)
  if (number !== undefined) rows.push({ id, value: formatNumber(number) })
}

function addStringRow(rows: OptimizerAuditParameter[], id: string, value: unknown) {
  const text = readString(value)
  if (text) rows.push({ id, value: text })
}

function formatParamOverride(value: unknown) {
  if (!isRecord(value)) return formatScalar(value)
  const min = readNumber(value.min)
  const max = readNumber(value.max)
  const step = readNumber(value.step)
  if (min !== undefined && max !== undefined && step !== undefined) {
    return `${formatNumber(min)} - ${formatNumber(max)} / ${formatNumber(step)}`
  }
  if (Array.isArray(value.options)) {
    return formatOptions(value.options)
  }
  return formatScalar(value)
}

function formatOptions(values: unknown[]) {
  if (values.length === 0) return 'No options'
  const visible = values.slice(0, 4).map(formatScalar)
  return values.length > visible.length ? `${visible.join(', ')} +${values.length - visible.length}` : visible.join(', ')
}

function formatRange(rangeValue: unknown, lookbackValue: unknown) {
  const lookback = isRecord(lookbackValue) ? lookbackValue : null
  const lookbackAmount = lookback ? readNumber(lookback.amount) : undefined
  const lookbackUnit = lookback ? readString(lookback.unit) : undefined
  if (lookbackAmount !== undefined && lookbackAmount > 0 && lookbackUnit) {
    return `Last ${formatNumber(lookbackAmount)}${lookbackUnitSuffix(lookbackUnit)}`
  }

  const range = isRecord(rangeValue) ? rangeValue : null
  const from = range ? readNumber(range.from) : undefined
  const to = range ? readNumber(range.to) : undefined
  if (from === undefined || to === undefined) return undefined
  return `${formatTimestamp(from)} - ${formatTimestamp(to)}`
}

function lookbackUnitSuffix(unit: string) {
  if (unit === 'hour') return 'h'
  if (unit === 'day') return 'd'
  if (unit === 'week') return 'w'
  if (unit === 'month') return 'mo'
  return ` ${unit}`
}

function formatTimestamp(value: number) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return dateRangeFormatter.format(date)
}

function formatList(values: string[] | undefined, emptyLabel: string) {
  if (!values || values.length === 0) return emptyLabel
  if (values.length <= 3) return values.join(', ')
  return `${values.slice(0, 3).join(', ')} +${values.length - 3}`
}

function formatScalar(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return formatNumber(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (value === null || value === undefined) return 'n/a'
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return String(value)
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: Number.isInteger(value) ? 0 : 6,
  }).format(value)
}

function readString(value: unknown) {
  return typeof value === 'string' && value.trim() ? value : undefined
}

function readNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function readBoolean(value: unknown) {
  return typeof value === 'boolean' ? value : undefined
}

function readStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
