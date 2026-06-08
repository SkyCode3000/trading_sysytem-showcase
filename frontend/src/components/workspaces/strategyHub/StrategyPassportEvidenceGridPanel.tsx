import { useI18n } from '../../../i18n'
import { formatCount } from './strategyHubModel'
import type { EvidenceView } from './strategyPassportArtifactModalModel'

export function EvidenceParameterGridPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground">{t('modal.passport.parameterGrid')}</div>
        <div className="text-[10px] text-muted-foreground">
          {formatCount(evidence.parameterGrid.length)}
        </div>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {evidence.parameterGrid.length > 0 ? (
          evidence.parameterGrid.map((param) => {
            const range =
              param.kind === 'numeric'
                ? [param.min, param.max]
                    .map((value) => (typeof value === 'number' ? String(value) : null))
                    .filter(Boolean)
                    .join('..')
                : param.options.join(', ')
            const detail =
              param.kind === 'numeric'
                ? [range, typeof param.step === 'number' ? t('modal.passport.step', { step: param.step }) : null]
                    .filter(Boolean)
                    .join(' / ')
                : range
            return (
              <div
                key={param.id}
                className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-2 text-[10px]"
                title={`${param.id}: ${detail}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-foreground/90">
                    {param.label}
                  </span>
                  {typeof param.points === 'number' ? (
                    <span className="shrink-0 text-muted-foreground">
                      {formatCount(param.points)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 truncate text-muted-foreground">{detail || '-'}</div>
              </div>
            )
          })
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            {t('modal.passport.fixedDefaults')}
          </div>
        )}
      </div>
    </div>
  )
}
