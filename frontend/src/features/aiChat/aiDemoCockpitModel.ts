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
    title: 'Strategy source',
    runningDetail: 'Reading the exact code from the editor',
    doneDetail: 'Exact strategy source captured',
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
    title: 'Code change',
    runningDetail: 'Applying a focused change and validating it',
    doneDetail: 'Change applied and validation returned',
  },
  set_code: {
    stepId: 'rewrite',
    title: 'Editor update',
    runningDetail: 'Updating the strategy code and validating it',
    doneDetail: 'Editor update returned validation',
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
  return [location, verdict].filter(Boolean).join(' · ')
}

const isErrorResult = (event: AiDemoCockpitEvent, parsed: unknown) => {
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

export const createManualDemoCockpitSnapshot = (enabled: boolean): AiDemoCockpitSnapshot => ({
  title: 'AI Demo Cockpit',
  subtitle: enabled
    ? 'Manual visual mode is armed. It will only visualize steps from your next AI request.'
    : 'Manual visual mode is off.',
  status: enabled ? 'armed' : 'disabled',
  statusLabel: enabled ? 'Armed manually' : 'Disabled',
  note: enabled
    ? 'No research step starts from this card. Send a normal request when you want the AI to act.'
    : 'Tool calls and validation will stay hidden behind normal assistant answers.',
  steps: enabled
    ? [
        {
          id: 'manual',
          title: 'Manual trigger',
          detail: 'Waiting for your next command',
          status: 'running',
        },
        {
          id: 'observe',
          title: 'No autoplay',
          detail: 'Only real requested AI actions will appear here',
          status: 'waiting',
        },
      ]
    : [
        {
          id: 'manual-off',
          title: 'Cockpit hidden',
          detail: 'You can enable it again with the Cockpit button',
          status: 'done',
        },
      ],
})

export const buildAiDemoCockpitSnapshot = (
  events: AiDemoCockpitEvent[],
  isFinal: boolean,
): AiDemoCockpitSnapshot | null => {
  if (events.length === 0) return null

  const steps = new Map<string, AiDemoCockpitStep>()
  for (const event of events) {
    const descriptor = TOOL_DESCRIPTORS[event.name] ?? DEFAULT_DESCRIPTOR
    const parsed = parseJson(event.content)
    const id = `${descriptor.stepId}-${event.id || event.name}`

    if (event.phase === 'requested') {
      steps.set(id, {
        id,
        title: descriptor.title,
        detail: descriptor.runningDetail,
        status: 'running',
      })
      continue
    }

    const status: AiDemoCockpitStepStatus = isErrorResult(event, parsed)
      ? 'error'
      : isWarningResult(parsed)
        ? 'warning'
        : 'done'
    const detail = validationDetail(parsed) ?? artifactDetail(event) ?? descriptor.doneDetail
    steps.set(id, {
      id,
      title: descriptor.title,
      detail,
      status,
    })
  }

  const orderedSteps = Array.from(steps.values()).slice(-7)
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
    subtitle: 'Manual cockpit view of the actions this answer actually used.',
    status,
    statusLabel:
      status === 'error'
        ? 'Needs attention'
        : status === 'warning'
          ? 'Review suggested'
          : status === 'complete'
            ? 'Completed'
            : 'In progress',
    note: 'This card is visual only. It does not launch extra scans, patches, or backtests.',
    steps: orderedSteps,
    metrics: extractValidationMetrics(events),
  }
}
