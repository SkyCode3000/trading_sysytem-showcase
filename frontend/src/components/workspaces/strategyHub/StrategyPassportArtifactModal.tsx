import { useEffect, useMemo, useState } from 'react'
import {
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react'
import {
  api,
  type StrategyPassportArtifactDetailResponse,
  type StrategyPassportArtifactSummary,
} from '../../../lib/api'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import Modal from '../../ui/Modal'
import Button from '../../ui/Button'
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  passportTone,
  riskTone,
  toneClassName,
} from './strategyHubModel'
import {
  ArtifactListItem,
  CertificationTimelinePanel,
  EvidenceChipsPanel,
  EvidenceGatesPanel,
  EvidenceHashTile,
  EvidenceMetric,
  EvidenceParameterGridPanel,
  EvidenceQualitySignalsPanel,
  EvidenceValidationWindowsPanel,
  StaleEvidencePanel,
} from './StrategyPassportArtifactModalPieces'
import {
  evidenceViewFromDetail,
  shortPassportValue,
} from './strategyPassportArtifactModalModel'

type StrategyPassportArtifactModalProps = {
  open: boolean
  scriptId: string | null
  scriptName: string | null
  onClose: () => void
}

export default function StrategyPassportArtifactModal({
  open,
  scriptId,
  scriptName,
  onClose,
}: StrategyPassportArtifactModalProps) {
  const { t } = useI18n()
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
      ariaLabel={t('modal.passport.aria')}
      overlayClassName="md:px-4 md:py-4"
      panelClassName="h-[min(820px,calc(100dvh-2rem))] w-[min(1120px,calc(100vw-32px))] overflow-hidden rounded-lg"
    >
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-start justify-between gap-4 border-b border-border/55 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-[hsl(var(--primary)/0.94)]" />
              <h2 className="truncate text-base font-semibold text-foreground">
                {t('modal.passport.title')}
              </h2>
            </div>
            <div className="mt-1 truncate text-xs text-muted-foreground" title={scriptName ?? ''}>
              {scriptName ?? t('modal.passport.strategyFallback')}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.20)] text-muted-foreground transition hover:text-foreground"
            aria-label={t('common.close')}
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
              <div className="text-xs font-semibold text-foreground">{t('modal.passport.savedPassports')}</div>
              {isLoadingList ? (
                <Loader2 size={13} className="animate-spin text-muted-foreground" />
              ) : null}
            </div>
            <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1 lg:max-h-[calc(100dvh-156px)]">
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
                  {t('modal.passport.noSaved')}
                </div>
              ) : null}
            </div>
          </aside>

          <section className="min-h-0 overflow-y-auto p-5">
            {isLoadingDetail ? (
              <div className="flex min-h-[320px] items-center justify-center text-sm text-muted-foreground">
                <Loader2 size={15} className="mr-2 animate-spin" />
                {t('modal.passport.loadingArtifact')}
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
                      <span>{shortPassportValue(selectedArtifact.id)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] px-4 py-2 text-right">
                    <div className="text-2xl font-semibold text-foreground">
                      {formatPercent(selectedArtifact.trust_score)}
                    </div>
                    <div className="mt-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      {t('modal.passport.trust')}
                    </div>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  <EvidenceMetric label={t('modal.passport.coverage')} value={formatPercent(evidence.coverageScore)} />
                  <EvidenceMetric
                    label={t('modal.passport.confidence')}
                    value={formatPercent(evidence.confidenceScore)}
                  />
                  <EvidenceMetric label={t('modal.passport.slots')} value={formatCount(evidence.marketSlots)} />
                  <EvidenceMetric
                    label={t('modal.passport.mode')}
                    value={evidence.executionMode ?? '-'}
                    tone={evidence.executionMode === 'cpu' ? 'good' : 'neutral'}
                  />
                </div>

                <div className="grid gap-2 lg:grid-cols-3">
                  <EvidenceHashTile icon="artifact" label={t('modal.passport.artifact')} value={evidence.artifactKey} />
                  <EvidenceHashTile icon="hash" label={t('modal.passport.code')} value={evidence.codeChecksum} />
                  <EvidenceHashTile icon="hash" label={t('modal.passport.grid')} value={evidence.gridHash} />
                </div>

                <div className="grid gap-3 lg:grid-cols-2">
                  <EvidenceChipsPanel label={t('modal.passport.markets')} items={evidence.symbols} />
                  <EvidenceChipsPanel label={t('modal.passport.timeframes')} items={evidence.timeframes} />
                </div>

                <StaleEvidencePanel evidence={evidence} />
                <EvidenceQualitySignalsPanel evidence={evidence} />
                <EvidenceValidationWindowsPanel evidence={evidence} />
                <EvidenceParameterGridPanel evidence={evidence} />
                <EvidenceGatesPanel evidence={evidence} />
                <CertificationTimelinePanel events={detail?.events ?? []} />
              </div>
            ) : (
              <div className="flex min-h-[320px] items-center justify-center text-sm text-muted-foreground">
                {t('modal.passport.selectSaved')}
              </div>
            )}
          </section>
        </div>

        <div className="flex justify-end border-t border-border/55 px-5 py-3">
          <Button size="sm" variant="secondary" onClick={onClose}>
            {t('common.close')}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
