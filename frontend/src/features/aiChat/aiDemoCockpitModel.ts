export type AiDemoCockpitStepStatus = 'waiting' | 'running' | 'done' | 'warning' | 'error'

export type AiDemoCockpitStatus = 'armed' | 'running' | 'complete' | 'warning' | 'error' | 'disabled'

export interface AiDemoCockpitMetric {
  label: string
  before?: string
  after?: string
  value?: string
  tone?: 'neutral' | 'positive' | 'warning' | 'danger'
}

export interface AiDemoCockpitStep {
  id: string
  title: string
  detail: string
  status: AiDemoCockpitStepStatus
}

export interface AiDemoCockpitSnapshot {
  title: string
  subtitle: string
  status: AiDemoCockpitStatus
  statusLabel: string
  note?: string
  steps: AiDemoCockpitStep[]
  metrics?: AiDemoCockpitMetric[]
}

export interface AiDemoCockpitEvent {
  id: string
  name: string
  phase: 'requested' | 'result'
  content?: string
  imageCount?: number
  tableCount?: number
}

type ToolDescriptor = {
  stepId: string
  title: string
  runningDetail: string
  doneDetail: string
}

const TOOL_DESCRIPTORS: Record<string, ToolDescriptor> = {
  get_current_code: {
    stepId: 'read-code',
    title: 'Source review',
    runningDetail: 'Reading exact strategy source',
    doneDetail: 'Strategy source captured',
  },
  get_backtest_results: {
    stepId: 'baseline',
    title: 'Baseline metrics',
    runningDetail: 'Loading current report metrics',
    doneDetail: 'Current backtest metrics loaded',
  },
  get_trades: {
    stepId: 'trades',
    title: 'Trade inspection',
    runningDetail: 'Inspecting recent strategy trades',
    doneDetail: 'Trade list inspected',
  },
  set_code_patch: {
    stepId: 'patch',
    title: 'Candidate validation',
    runningDetail: 'Applying focused change with validation',
    doneDetail: 'Candidate validation returned',
  },
  set_code: {
    stepId: 'rewrite',
    title: 'Full source update',
    runningDetail: 'Updating strategy source with validation',
    doneDetail: 'Source validation returned',
  },
  run_backtest: {
    stepId: 'backtest',
    title: 'Backtest',
    runningDetail: 'Running a strategy backtest',
    doneDetail: 'Backtest completed',
  },
  run_python: {
    stepId: 'data-analysis',
    title: 'Market data',
    runningDetail: 'Analyzing market data',
    doneDetail: 'Data analysis completed',
  },
  switch_chart: {
    stepId: 'chart',
    title: 'Chart focus',
    runningDetail: 'Switching the visible market',
    doneDetail: 'Chart switched',
  },
  web_search: {
    stepId: 'web',
    title: 'External context',
    runningDetail: 'Checking current external sources',
    doneDetail: 'External context checked',
  },
  fetch_url: {
    stepId: 'source',
    title: 'Source check',
    runningDetail: 'Opening a source',
    doneDetail: 'Source checked',
  },
  create_plan: {
    stepId: 'plan',
    title: 'Research plan',
    runningDetail: 'Creating a controlled plan',
    doneDetail: 'Research plan created',
  },
  update_plan: {
    stepId: 'plan-update',
    title: 'Plan update',
    runningDetail: 'Updating the research plan',
    doneDetail: 'Research plan updated',
  },
}

const DEFAULT_DESCRIPTOR: ToolDescriptor = {
  stepId: 'tool',
  title: 'Research step',
  runningDetail: 'Running a controlled step',
  doneDetail: 'Step completed',
}

const ERROR_DETAILS: Record<string, string> = {
  get_current_code: 'Source read failed',
  get_backtest_results: 'Baseline metrics failed',
  get_trades: 'Trade inspection failed',
  set_code_patch: 'Candidate patch failed',
  set_code: 'Source update failed',
  run_backtest: 'Backtest failed',
  run_python: 'Data analysis failed',
  switch_chart: 'Chart switch failed',
  web_search: 'External context failed',
  fetch_url: 'Source check failed',
  create_plan: 'Plan creation failed',
  update_plan: 'Plan update failed',
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseJson = (content: string | undefined): unknown => {
  if (!content?.trim()) return undefined
  try {
    return JSON.parse(content)
  } catch {
    return undefined
  }
}

const formatNumber = (value: unknown, digits = 2) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return value.toFixed(digits)
}

const formatPercent = (value: unknown) => {
  const formatted = formatNumber(value, 2)
  return formatted === undefined ? undefined : `${formatted}%`
}

const validationDetail = (parsed: unknown) => {
  if (!isRecord(parsed)) return undefined
  const validation = parsed.validation
  if (!isRecord(validation)) return undefined

  const symbol = typeof validation.symbol === 'string' ? validation.symbol : undefined
  const timeframe = typeof validation.timeframe === 'string' ? validation.timeframe : undefined
  const verdict = typeof validation.verdict === 'string' ? validation.verdict.replace(/_/g, ' ') : undefined
  const location = symbol && timeframe ? `${symbol} / ${timeframe}` : symbol ?? timeframe
  return [location, verdict].filter(Boolean).join(' - ')
}

const isErrorResult = (event: AiDemoCockpitEvent, parsed: unknown) => {
  if ((event.imageCount ?? 0) > 0 || (event.tableCount ?? 0) > 0) return false
  const text = event.content?.trim() ?? ''
  if (/^(error|stderr|traceback|backtest failed)/i.test(text)) return true
  return isRecord(parsed) && (parsed.status === 'error' || parsed.status === 'needs_repair')
}

const isWarningResult = (parsed: unknown) => {
  if (!isRecord(parsed)) return false
  if (parsed.rollback_suggested === true) return true
  const validation = parsed.validation
  if (!isRecord(validation)) return false
  return validation.status === 'rejected' || validation.verdict === 'worse' || validation.verdict === 'mixed_trade_count_collapse'
}

const artifactDetail = (event: AiDemoCockpitEvent) => {
  const parts = [
    event.tableCount ? `${event.tableCount} table${event.tableCount === 1 ? '' : 's'}` : undefined,
    event.imageCount ? `${event.imageCount} chart${event.imageCount === 1 ? '' : 's'}` : undefined,
  ].filter(Boolean)
  return parts.length ? `Rendered ${parts.join(' and ')}` : undefined
}

const errorDetail = (event: AiDemoCockpitEvent, parsed: unknown) => {
  if (isRecord(parsed)) {
    if (parsed.error === 'find_not_found') return 'Patch target was not found'
    if (parsed.error === 'code_hash_mismatch') return 'Source changed before patch'
    if (parsed.error === 'no_replacements') return 'Patch made no source changes'
    if (parsed.error === 'empty_code') return 'No source code was provided'
  }
  return ERROR_DETAILS[event.name] ?? 'Step failed'
}

const resultDetail = (
  descriptor: ToolDescriptor,
  event: AiDemoCockpitEvent,
  parsed: unknown,
  status: AiDemoCockpitStepStatus,
) => {
  if (status === 'error') return errorDetail(event, parsed)
  if (status === 'warning') return validationDetail(parsed) || 'Validation needs review'
  return validationDetail(parsed) ?? artifactDetail(event) ?? descriptor.doneDetail
}

const withAttemptCount = (detail: string, attemptCount: number, status: AiDemoCockpitStepStatus) => {
  if (attemptCount <= 1) return detail
  if (status === 'running') return `${detail} (attempt ${attemptCount})`
  return `${detail} after ${attemptCount} attempts`
}

const metricTone = (label: string, before: unknown, after: unknown): AiDemoCockpitMetric['tone'] => {
  if (typeof before !== 'number' || typeof after !== 'number') return 'neutral'
  const delta = after - before
  if (label === 'Max DD') {
    if (delta < 0) return 'positive'
    if (delta > 0) return 'warning'
    return 'neutral'
  }
  if (delta > 0) return 'positive'
  if (delta < 0) return 'warning'
  return 'neutral'
}

const extractValidationMetrics = (events: AiDemoCockpitEvent[]): AiDemoCockpitMetric[] => {
  const metrics: AiDemoCockpitMetric[] = []
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const parsed = parseJson(events[index].content)
    if (!isRecord(parsed) || !isRecord(parsed.validation)) continue
    const baseline = parsed.validation.baseline
    const candidate = parsed.validation.candidate
    if (!isRecord(baseline) || !isRecord(candidate)) continue

    const candidates: Array<[string, keyof typeof baseline, (value: unknown) => string | undefined]> = [
      ['PF', 'profit_factor', (value) => formatNumber(value, 2)],
      ['Return', 'return_percent', formatPercent],
      ['Trades', 'trades', (value) => (typeof value === 'number' ? String(value) : undefined)],
      ['Max DD', 'max_drawdown_percent', formatPercent],
    ]

    for (const [label, key, formatter] of candidates) {
      const before = baseline[key]
      const after = candidate[key]
      const beforeText = formatter(before)
      const afterText = formatter(after)
      if (beforeText === undefined || afterText === undefined) continue
      metrics.push({
        label,
        before: beforeText,
        after: afterText,
        tone: metricTone(label, before, after),
      })
    }
    break
  }
  return metrics
}

export const parseAiDemoCockpitCommand = (text: string): 'enable' | 'disable' | null => {
  const normalized = text.trim().toLowerCase()
  if (!normalized) return null
  if (/^\/(?:demo[-_\s]?)?cockpit(?:\s+(?:on|enable|start))?$/.test(normalized)) return 'enable'
  if (/^\/(?:demo[-_\s]?)?cockpit\s+(?:off|disable|stop)$/.test(normalized)) return 'disable'
  if (/^(?:ai\s+)?demo\s+cockpit(?:\s+(?:on|enable|start))?$/.test(normalized)) return 'enable'
  if (/^(?:ai\s+)?demo\s+cockpit\s+(?:off|disable|stop)$/.test(normalized)) return 'disable'
  return null
}

export const buildAiDemoCockpitSnapshot = (
  events: AiDemoCockpitEvent[],
  isFinal: boolean,
): AiDemoCockpitSnapshot | null => {
  if (events.length === 0) return null

  type InternalStep = AiDemoCockpitStep & {
    attemptIds: Set<string>
    order: number
    successfulDetail?: string
    successfulStatus?: Extract<AiDemoCockpitStepStatus, 'done' | 'warning'>
  }

  const steps = new Map<string, InternalStep>()
  events.forEach((event, index) => {
    const descriptor = TOOL_DESCRIPTORS[event.name] ?? DEFAULT_DESCRIPTOR
    const parsed = parseJson(event.content)
    const id = descriptor.stepId
    const current = steps.get(id)
    const attemptIds = current?.attemptIds ?? new Set<string>()
    attemptIds.add(event.id || `${event.name}-${index}`)

    if (event.phase === 'requested') {
      steps.set(id, {
        ...(current ?? {}),
        id,
        title: descriptor.title,
        detail: descriptor.runningDetail,
        status: 'running',
        attemptIds,
        order: index,
      })
      return
    }

    const status: AiDemoCockpitStepStatus = isErrorResult(event, parsed)
      ? 'error'
      : isWarningResult(parsed)
        ? 'warning'
        : 'done'
    const detail = resultDetail(descriptor, event, parsed, status)
    if (status === 'error' && current?.successfulStatus && current.successfulDetail) {
      steps.set(id, {
        id,
        title: descriptor.title,
        detail: current.successfulDetail,
        status: current.successfulStatus,
        attemptIds,
        order: index,
        successfulDetail: current.successfulDetail,
        successfulStatus: current.successfulStatus,
      })
      return
    }

    steps.set(id, {
      id,
      title: descriptor.title,
      detail,
      status,
      attemptIds,
      order: index,
      successfulDetail: status === 'done' || status === 'warning' ? detail : current?.successfulDetail,
      successfulStatus: status === 'done' || status === 'warning' ? status : current?.successfulStatus,
    })
  })

  const orderedSteps = Array.from(steps.values())
    .sort((lhs, rhs) => lhs.order - rhs.order)
    .slice(-5)
    .map(({ attemptIds, order: _order, successfulDetail: _successfulDetail, successfulStatus: _successfulStatus, ...step }) => ({
      ...step,
      detail: withAttemptCount(step.detail, attemptIds.size, step.status),
    }))
  const hasError = orderedSteps.some((step) => step.status === 'error')
  const hasWarning = orderedSteps.some((step) => step.status === 'warning')
  const hasRunning = orderedSteps.some((step) => step.status === 'running')
  const status: AiDemoCockpitStatus = hasError
    ? 'error'
    : hasWarning
      ? 'warning'
      : hasRunning || !isFinal
        ? 'running'
        : 'complete'

  return {
    title: 'AI Research Run',
    subtitle: 'Controlled audit view of actual AI actions.',
    status,
    statusLabel:
      status === 'error'
        ? 'Needs attention'
        : status === 'warning'
          ? 'Needs review'
          : status === 'complete'
            ? 'Completed'
            : 'In progress',
    note: 'Cockpit is visual only: it shows requested AI actions and never starts extra scans, patches, or backtests by itself.',
    steps: orderedSteps,
    metrics: extractValidationMetrics(events),
  }
}
