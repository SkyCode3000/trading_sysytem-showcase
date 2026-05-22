import { Loader2, Sparkles } from 'lucide-react'
import { useI18n } from '../../i18n'

type GridOptimizerAiFillActionBarProps = {
  aiGridFillSummary: string | null
  handleAiFillGrid: () => Promise<void>
  inputCount: number
  isAiFillingGrid: boolean
  isLoadingInputs: boolean
}

export default function GridOptimizerAiFillActionBar({
  aiGridFillSummary,
  handleAiFillGrid,
  inputCount,
  isAiFillingGrid,
  isLoadingInputs,
}: GridOptimizerAiFillActionBarProps) {
  const { t } = useI18n()
  const disabled = isLoadingInputs || isAiFillingGrid || inputCount === 0

  return (
    <div className="flex shrink-0 flex-col gap-3 rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-3 shadow-none sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-primary">
          <Sparkles size={18} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground">{t('scan.ai.title')}</div>
          {aiGridFillSummary ? (
            <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
              {aiGridFillSummary}
            </div>
          ) : (
            <div className="mt-1 text-xs text-muted-foreground">
              {inputCount > 0
                ? t('scan.ai.inputsReady', { count: inputCount })
                : t('scan.ai.loadInputsFirst')}
            </div>
          )}
        </div>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          void handleAiFillGrid()
        }}
        className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/35 bg-[hsl(var(--primary)/0.12)] px-3.5 text-sm font-semibold text-primary transition hover:border-primary/55 hover:bg-[hsl(var(--primary)/0.18)] disabled:cursor-not-allowed disabled:opacity-55"
        title={inputCount === 0 ? t('scan.ai.loadInputsFirst') : t('scan.ai.fillTitle')}
      >
        {isAiFillingGrid ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <Sparkles size={16} />
        )}
        {t('scan.ai.fillButton')}
      </button>
    </div>
  )
}
