import { FileText, Hash } from 'lucide-react'
import { cn } from '../../../lib/cn'
import {
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'
import { shortPassportValue } from './strategyPassportArtifactModalModel'

export { ArtifactListItem } from './StrategyPassportArtifactListItem'
export { CertificationTimelinePanel } from './StrategyPassportCertificationTimelinePanel'
export {
  EvidenceGatesPanel,
  EvidenceParameterGridPanel,
  EvidenceQualitySignalsPanel,
  EvidenceValidationWindowsPanel,
  StaleEvidencePanel,
} from './StrategyPassportEvidencePanels'

export function EvidenceMetric({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: StrategyHubTone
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

export function EvidenceHashTile({
  icon,
  label,
  value,
}: {
  icon: 'artifact' | 'hash'
  label: string
  value?: string | null
}) {
  const Icon = icon === 'artifact' ? FileText : Hash
  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <Icon size={11} />
        {label}
      </div>
      <div className="mt-1 truncate font-mono text-[11px] text-foreground" title={value ?? ''}>
        {shortPassportValue(value)}
      </div>
    </div>
  )
}

export function EvidenceChipsPanel({
  label,
  items,
}: {
  label: string
  items: string[]
}) {
  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-xs font-semibold text-foreground">{label}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.length > 0 ? (
          items.map((item) => (
            <span
              key={item}
              className="rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.22)] px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {item}
            </span>
          ))
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>
    </div>
  )
}
