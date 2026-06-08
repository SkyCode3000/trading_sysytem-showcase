import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import { stageTone, toneClassName } from './strategyHubModel'
import type { EvidenceView } from './strategyPassportArtifactModalModel'

export function StaleEvidencePanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  if (!evidence.stale) return null
  return (
    <div className="rounded-lg border border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-destructive">
      <div className="flex items-center gap-2 font-semibold">
        <AlertTriangle size={13} />
        {t('modal.passport.staleEvidence')}
      </div>
      {evidence.staleReasons.length > 0 ? (
        <div className="mt-1 leading-5">{evidence.staleReasons[0]}</div>
      ) : null}
    </div>
  )
}

export function EvidenceGatesPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-xs font-semibold text-foreground">{t('modal.passport.evidenceGates')}</div>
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
  )
}
