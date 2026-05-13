import { Loader2, Sparkles } from 'lucide-react'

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
  const disabled = isLoadingInputs || isAiFillingGrid || inputCount === 0

  return (
    <div className="flex shrink-0 flex-col gap-3 rounded-[14px] border border-primary/25 bg-[linear-gradient(135deg,hsl(var(--primary)/0.14),hsl(var(--surface-soft)/0.16))] px-4 py-3 shadow-[0_14px_34px_hsl(var(--shadow)/0.18)] sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-primary/30 bg-[hsl(var(--primary)/0.16)] text-primary">
          <Sparkles size={18} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold text-foreground">AI grid fill</div>
          {aiGridFillSummary ? (
            <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
              {aiGridFillSummary}
            </div>
          ) : (
            <div className="mt-1 text-xs text-muted-foreground">
              {inputCount > 0 ? `${inputCount} inputs ready` : 'Load strategy inputs first'}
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
        className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border border-primary/45 bg-[hsl(var(--primary)/0.22)] px-4 text-sm font-semibold text-primary transition hover:border-primary/70 hover:bg-[hsl(var(--primary)/0.3)] disabled:cursor-not-allowed disabled:opacity-55"
        title={inputCount === 0 ? 'Load strategy inputs first' : 'Fill this scan grid'}
      >
        {isAiFillingGrid ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <Sparkles size={16} />
        )}
        AI Fill
      </button>
    </div>
  )
}
