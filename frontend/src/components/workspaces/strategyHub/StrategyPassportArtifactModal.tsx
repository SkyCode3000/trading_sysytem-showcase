import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Hash,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  api,
  type StrategyPassportArtifactDetailResponse,
  type StrategyPassportArtifactSummary,
} from '../../../lib/api'
import { cn } from '../../../lib/cn'
import Modal from '../../ui/Modal'
import Button from '../../ui/Button'
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  passportTone,
  riskTone,
  stageTone,
  toneClassName,
} from './strategyHubModel'

type StrategyPassportArtifactModalProps = {
  open: boolean
  scriptId: string | null
  scriptName: string | null
  onClose: () => void
}

type EvidenceGate = {
  id: string
  label: string
  status: string
  detail: string
}

type EvidenceView = {
  artifactKey: string
  codeChecksum: string
  gridHash: string | null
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

const shortValue = (value?: string | null) => {
  if (!value) return '-'
  if (value.length <= 18) return value
  return `${value.slice(0, 8)}...${value.slice(-6)}`
}

const evidenceViewFromDetail = (
  detail: StrategyPassportArtifactDetailResponse | null,
): EvidenceView => {
  const evidence = asRecord(detail?.evidence)
  const rawGates = Array.isArray(evidence.gates) ? evidence.gates : []
  const gates = rawGates.map((item, index) => {
    const gate = asRecord(item)
    return {
      id: asString(gate.id) ?? `gate-${index}`,
      label: asString(gate.label) ?? asString(gate.id) ?? `Gate ${index + 1}`,
      status: asString(gate.status) ?? 'pending',
      detail: asString(gate.detail) ?? '',
    }
  })

  return {
    artifactKey: asString(evidence.artifact_key) ?? detail?.artifact.artifact_key ?? '-',
    codeChecksum: asString(evidence.code_checksum) ?? detail?.artifact.code_checksum ?? '-',
    gridHash: asString(evidence.grid_hash) ?? detail?.artifact.grid_hash ?? null,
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

function ArtifactListItem({
  artifact,
  active,
  onSelect,
}: {
  artifact: StrategyPassportArtifactSummary
  active: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'w-full rounded-lg border px-3 py-2 text-left transition',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--primary)/0.10)]'
          : 'border-border/55 bg-[hsl(var(--surface-soft)/0.16)] hover:border-[hsl(var(--primary)/0.22)] hover:bg-[hsl(var(--surface-soft)/0.28)]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">
            {artifact.readiness_state}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
            <span>{formatRelativeTime(artifact.created_at)}</span>
            <span>{formatCount(artifact.market_slots)} slots</span>
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 rounded-lg border px-2 py-1 text-right',
            toneClassName[passportTone(artifact.readiness_state)],
          )}
        >
          <div className="text-xs font-semibold">{formatPercent(artifact.trust_score)}</div>
        </div>
      </div>
    </button>
  )
}

function EvidenceMetric({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: 'good' | 'warn' | 'bad' | 'running' | 'neutral'
}) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', toneClassName[tone])}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] opacity-75">
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-semibold" title={value}>
        {value}
      </div>
    </div>
  )
}

export default function StrategyPassportArtifactModal({
  open,
  scriptId,
  scriptName,
  onClose,
}: StrategyPassportArtifactModalProps) {
  const [items, setItems] = useState<StrategyPassportArtifactSummary[]>([])
  const [selectedArtifactId, setSelectedArtifactId] = useState<string | null>(null)
  const [detail, setDetail] = useState<StrategyPassportArtifactDetailResponse | null>(null)
  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !scriptId) return
    let cancelled = false

    setItems([])
    setDetail(null)
    setSelectedArtifactId(null)
    setError(null)
    setIsLoadingList(true)

    void api
      .strategyPassportArtifacts(scriptId, { limit: 12 })
      .then((response) => {
        if (cancelled) return
        setItems(response.items)
        setSelectedArtifactId(response.items[0]?.id ?? null)
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport history')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingList(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, scriptId])

  useEffect(() => {
    if (!open || !scriptId || !selectedArtifactId) return
    let cancelled = false

    setDetail(null)
    setError(null)
    setIsLoadingDetail(true)

    void api
      .strategyPassportArtifactDetail(scriptId, selectedArtifactId)
      .then((response) => {
        if (!cancelled) {
          setDetail(response)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load passport artifact')
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingDetail(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [open, scriptId, selectedArtifactId])

  const evidence = useMemo(() => evidenceViewFromDetail(detail), [detail])
  const selectedArtifact = detail?.artifact ?? items.find((item) => item.id === selectedArtifactId)

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="Strategy passport evidence"
      panelClassName="max-h-[88vh] w-[min(1120px,calc(100vw-32px))] overflow-hidden rounded-lg"
    >
      <div className="flex max-h-[88vh] flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-border/55 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[hsl(var(--primary)/0.94)]" />
              <h2 className="truncate text-base font-semibold text-foreground">
                Passport evidence
              </h2>
            </div>
            <div className="mt-1 truncate text-xs text-muted-foreground" title={scriptName ?? ''}>
              {scriptName ?? 'Strategy'}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.20)] text-muted-foreground transition hover:text-foreground"
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        {error ? (
          <div className="mx-5 mt-4 rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-0 overflow-hidden lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="min-h-0 border-b border-border/55 p-4 lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-foreground">Saved passports</div>
              {isLoadingList ? (
                <Loader2 size={13} className="animate-spin text-muted-foreground" />
              ) : null}
            </div>
            <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1 lg:max-h-[calc(88vh-156px)]">
              {items.map((artifact) => (
                <ArtifactListItem
                  key={artifact.id}
                  artifact={artifact}
                  active={artifact.id === selectedArtifactId}
                  onSelect={() => setSelectedArtifactId(artifact.id)}
                />
              ))}
              {!isLoadingList && items.length === 0 ? (
                <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-6 text-center text-xs text-muted-foreground">
                  No saved passports yet.
                </div>
              ) : null}
            </div>
          </aside>

          <section className="min-h-0 overflow-y-auto p-5">
            {isLoadingDetail ? (
              <div className="flex min-h-[320px] items-center justify-center text-sm text-muted-foreground">
                <Loader2 size={15} className="mr-2 animate-spin" />
                Loading artifact...
              </div>
            ) : selectedArtifact ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.10em]',
                          toneClassName[passportTone(selectedArtifact.readiness_state)],
                        )}
                      >
                        {selectedArtifact.readiness_state}
                      </span>
                      <span
                        className={cn(
                          'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
                          toneClassName[riskTone(selectedArtifact.risk_level)],
                        )}
                      >
                        {selectedArtifact.risk_level}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      <span>{formatRelativeTime(selectedArtifact.created_at)}</span>
                      <span>{shortValue(selectedArtifact.id)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] px-4 py-2 text-right">
                    <div className="text-2xl font-semibold text-foreground">
                      {formatPercent(selectedArtifact.trust_score)}
                    </div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      Trust
                    </div>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <EvidenceMetric label="Coverage" value={formatPercent(evidence.coverageScore)} />
                  <EvidenceMetric
                    label="Confidence"
                    value={formatPercent(evidence.confidenceScore)}
                  />
                  <EvidenceMetric label="Slots" value={formatCount(evidence.marketSlots)} />
                  <EvidenceMetric
                    label="Mode"
                    value={evidence.executionMode ?? '-'}
                    tone={evidence.executionMode === 'cpu' ? 'good' : 'neutral'}
                  />
                </div>

                <div className="grid gap-2 lg:grid-cols-3">
                  <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      <FileText size={11} />
                      Artifact
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-foreground" title={evidence.artifactKey}>
                      {shortValue(evidence.artifactKey)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      <Hash size={11} />
                      Code
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-foreground" title={evidence.codeChecksum}>
                      {shortValue(evidence.codeChecksum)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      <Hash size={11} />
                      Grid
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-foreground" title={evidence.gridHash ?? ''}>
                      {shortValue(evidence.gridHash)}
                    </div>
                  </div>
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
                    <div className="text-xs font-semibold text-foreground">Markets</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {evidence.symbols.length > 0 ? (
                        evidence.symbols.map((symbol) => (
                          <span
                            key={symbol}
                            className="rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.22)] px-2 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {symbol}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
                    <div className="text-xs font-semibold text-foreground">Timeframes</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {evidence.timeframes.length > 0 ? (
                        evidence.timeframes.map((timeframe) => (
                          <span
                            key={timeframe}
                            className="rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.22)] px-2 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {timeframe}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">-</span>
                      )}
                    </div>
                  </div>
                </div>

                {evidence.stale ? (
                  <div className="rounded-lg border border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-destructive">
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle size={13} />
                      Stale evidence
                    </div>
                    {evidence.staleReasons.length > 0 ? (
                      <div className="mt-1 leading-5">{evidence.staleReasons[0]}</div>
                    ) : null}
                  </div>
                ) : null}

                <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
                  <div className="text-xs font-semibold text-foreground">Evidence gates</div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                    {evidence.gates.length > 0 ? (
                      evidence.gates.map((gate) => (
                        <div
                          key={gate.id}
                          className={cn(
                            'rounded-lg border px-2.5 py-2 text-[10px]',
                            toneClassName[stageTone(gate.status)],
                          )}
                          title={gate.detail}
                        >
                          <div className="flex items-center gap-1.5">
                            <CheckCircle2 size={11} />
                            <span className="truncate font-semibold">{gate.label}</span>
                          </div>
                          <div className="mt-1 truncate capitalize opacity-80">{gate.status}</div>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
                        -
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[320px] items-center justify-center text-sm text-muted-foreground">
                Select a saved passport.
              </div>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t border-border/55 px-5 py-3">
          <Button size="sm" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}
