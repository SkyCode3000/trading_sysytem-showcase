import type { StrategyPassportArtifactDetailResponse } from '../../../lib/api'

export type EvidenceGate = {
  id: string
  label: string
  status: string
  detail: string
}

export type EvidenceGridParam = {
  id: string
  label: string
  kind: string
  min: number | null
  max: number | null
  step: number | null
  options: string[]
  points: number | null
}

export type EvidenceQualitySignal = {
  id: string
  label: string
  status: string
  score: number | null
  detail: string
}

export type EvidenceValidationWindow = {
  id: string
  label: string
  status: string
  score: number | null
  markets: number | null
  candidates: number | null
  minBars: number | null
  maxBars: number | null
  confidenceScore: number | null
  stabilityScore: number | null
  executionScore: number | null
  tradeP90: number | null
  drawdownP90: number | null
  regimeLabel: string | null
  detail: string
}

export type EvidenceView = {
  artifactKey: string
  codeChecksum: string
  gridHash: string | null
  parameterGrid: EvidenceGridParam[]
  qualitySignals: EvidenceQualitySignal[]
  validationWindows: EvidenceValidationWindow[]
  symbols: string[]
  timeframes: string[]
  marketSlots: number | null
  coverageScore: number | null
  confidenceScore: number | null
  executionMode: string | null
  stale: boolean
  staleReasons: string[]
  gates: EvidenceGate[]
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

const asString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

export const shortPassportValue = (value?: string | null) => {
  if (!value) return '-'
  if (value.length <= 18) return value
  return `${value.slice(0, 8)}...${value.slice(-6)}`
}

export const evidenceViewFromDetail = (
  detail: StrategyPassportArtifactDetailResponse | null,
): EvidenceView => {
  const evidence = asRecord(detail?.evidence)
  const rawGates = Array.isArray(evidence.gates) ? evidence.gates : []
  const rawParameterGrid = Array.isArray(evidence.parameter_grid)
    ? evidence.parameter_grid
    : []
  const rawQualitySignals = Array.isArray(evidence.quality_signals)
    ? evidence.quality_signals
    : []
  const rawValidationWindows = Array.isArray(evidence.validation_windows)
    ? evidence.validation_windows
    : []
  const gates = rawGates.map((item, index) => {
    const gate = asRecord(item)
    return {
      id: asString(gate.id) ?? `gate-${index}`,
      label: asString(gate.label) ?? asString(gate.id) ?? `Gate ${index + 1}`,
      status: asString(gate.status) ?? 'pending',
      detail: asString(gate.detail) ?? '',
    }
  })
  const parameterGrid = rawParameterGrid.map((item, index) => {
    const param = asRecord(item)
    const id = asString(param.id) ?? `param-${index}`
    return {
      id,
      label: asString(param.label) ?? id,
      kind: asString(param.kind) ?? 'parameter',
      min: asNumber(param.min),
      max: asNumber(param.max),
      step: asNumber(param.step),
      options: asStringArray(param.options),
      points: asNumber(param.points),
    }
  })
  const qualitySignals = rawQualitySignals.map((item, index) => {
    const signal = asRecord(item)
    const id = asString(signal.id) ?? `signal-${index}`
    return {
      id,
      label: asString(signal.label) ?? id,
      status: asString(signal.status) ?? 'pending',
      score: asNumber(signal.score),
      detail: asString(signal.detail) ?? '',
    }
  })
  const validationWindows = rawValidationWindows.map((item, index) => {
    const window = asRecord(item)
    const id = asString(window.id) ?? `window-${index}`
    return {
      id,
      label: asString(window.label) ?? id,
      status: asString(window.status) ?? 'pending',
      score: asNumber(window.score),
      markets: asNumber(window.markets),
      candidates: asNumber(window.candidates),
      minBars: asNumber(window.min_bars),
      maxBars: asNumber(window.max_bars),
      confidenceScore: asNumber(window.confidence_score),
      stabilityScore: asNumber(window.stability_score),
      executionScore: asNumber(window.execution_score),
      tradeP90: asNumber(window.trade_p90),
      drawdownP90: asNumber(window.drawdown_p90),
      regimeLabel: asString(window.regime_label),
      detail: asString(window.detail) ?? '',
    }
  })

  return {
    artifactKey: asString(evidence.artifact_key) ?? detail?.artifact.artifact_key ?? '-',
    codeChecksum: asString(evidence.code_checksum) ?? detail?.artifact.code_checksum ?? '-',
    gridHash: asString(evidence.grid_hash) ?? detail?.artifact.grid_hash ?? null,
    parameterGrid,
    qualitySignals,
    validationWindows,
    symbols: asStringArray(evidence.symbols),
    timeframes: asStringArray(evidence.timeframes),
    marketSlots: asNumber(evidence.market_slots) ?? detail?.artifact.market_slots ?? null,
    coverageScore: asNumber(evidence.coverage_score) ?? detail?.artifact.coverage_score ?? null,
    confidenceScore: asNumber(evidence.confidence_score) ?? detail?.artifact.confidence_score ?? null,
    executionMode: asString(evidence.execution_mode),
    stale: evidence.stale === true,
    staleReasons: asStringArray(evidence.stale_reasons),
    gates,
  }
}
