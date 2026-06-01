import type { ReactNode } from 'react'
import { useI18n } from '../../i18n'

type OptimizerMode = 'manual' | 'schedule'

type GridOptimizerLaunchReviewPanelProps = {
  optimizerMode: OptimizerMode
  presentation?: 'modal' | 'panel'
  totalConfigs: bigint
  inputCombinations: bigint
  marketSlots: bigint
  preflightNotice: ReactNode
  errorMessage: string | null
  compactSummaryStrip: ReactNode
  actionPanel: ReactNode
  formatPresetCount: (value: number | bigint) => string
}

export default function GridOptimizerLaunchReviewPanel({
  optimizerMode,
  presentation = 'modal',
  totalConfigs,
  inputCombinations,
  marketSlots,
  preflightNotice,
  errorMessage,
  compactSummaryStrip,
  actionPanel,
  formatPresetCount,
}: GridOptimizerLaunchReviewPanelProps) {
  const { t } = useI18n()
  const slotLabel = marketSlots === 1n ? t('scan.launch.slot') : t('scan.launch.slots')

  return (
    <div className="shrink-0 border-t border-border/60 bg-transparent px-4 pb-4 pt-3">
      <div
        className={
          presentation === 'panel'
            ? 'space-y-2 rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-3'
            : 'space-y-3 rounded-[16px] border border-border/80 bg-[hsl(var(--panel-bg)/0.98)] px-4 py-3 shadow-[0_-10px_20px_hsl(var(--shadow)/0.1)]'
        }
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
          <span className="text-muted-foreground">
            {optimizerMode === 'schedule'
              ? t('scan.launch.scheduledWorkload')
              : t('scan.launch.estimatedWorkload')}
          </span>
          <span className="text-lg font-semibold text-foreground">{formatPresetCount(totalConfigs)}</span>
          <span className="text-muted-foreground">{t('scan.launch.configs')}</span>
          <span className="text-muted-foreground/75">
            {t('scan.launch.workloadFrom', {
              combinations: formatPresetCount(inputCombinations),
              slots: formatPresetCount(marketSlots),
              slotLabel,
            })}
          </span>
        </div>
        {preflightNotice}
        {errorMessage ? (
          <div
            className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]"
            role="alert"
          >
            {errorMessage}
          </div>
        ) : null}
        {compactSummaryStrip}
        {actionPanel}
      </div>
    </div>
  )
}
