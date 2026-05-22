import type { MouseEvent as ReactMouseEvent, RefObject } from 'react'
import { Loader2, MoreHorizontal, RotateCcw, Trash2 } from 'lucide-react'
import type { OptimizerRunSummary } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import {
  STATUS_TONES,
  formatTimestamp,
} from './gridOptimizerHistoryModel'
import {
  formatOptimizerStatusLabel,
  formatOptimizerTriggerLabel,
} from './gridOptimizerI18n'

type GridOptimizerHistoryRunHeaderProps = {
  activeRunId: string | null
  canCancel: boolean
  canDelete: boolean
  isMenuOpen: boolean
  menuRef: RefObject<HTMLDivElement>
  onCancelRun: (runId: string) => void
  onCloseMenu: () => void
  onDeleteRun: (run: OptimizerRunSummary) => void
  onRepeatRun: (run: OptimizerRunSummary) => void
  onToggleMenu: (runId: string) => void
  repeatingRunId: string | null
  run: OptimizerRunSummary
}

export default function GridOptimizerHistoryRunHeader({
  activeRunId,
  canCancel,
  canDelete,
  isMenuOpen,
  menuRef,
  onCancelRun,
  onCloseMenu,
  onDeleteRun,
  onRepeatRun,
  onToggleMenu,
  repeatingRunId,
  run,
}: GridOptimizerHistoryRunHeaderProps) {
  const { t } = useI18n()
  const tone = STATUS_TONES[run.status] ?? STATUS_TONES.completed

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
              tone.badge
            )}
          >
            {formatOptimizerStatusLabel(t, run.status)}
          </span>
          <span className="inline-flex items-center rounded-full border border-border/80 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {formatOptimizerTriggerLabel(t, run.trigger_source)}
          </span>
          {run.id === activeRunId && (
            <span className="inline-flex items-center rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-[hsl(var(--primary)/0.92)]">
              {t('scan.history.selected')}
            </span>
          )}
        </div>

        <div className="mt-1.5 truncate text-[15px] font-semibold text-foreground">
          {run.name ?? `Run ${run.id.slice(0, 8)}`}
        </div>
        <div className="mt-1 text-xs text-muted-foreground">
          {t('scan.history.queuedAt', { time: formatTimestamp(run.queued_at || run.created_at) })}
        </div>
      </div>

      <div className="flex items-center gap-2">
        {canCancel && (
          <Button
            variant="outline"
            size="xs"
            className="rounded-full px-3"
            onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
              event.stopPropagation()
              onCancelRun(run.id)
            }}
          >
            {t('common.cancel')}
          </Button>
        )}

        <div
          className="relative"
          ref={isMenuOpen ? menuRef : null}
        >
          <button
            type="button"
            aria-label="Run actions"
            onClick={(event) => {
              event.stopPropagation()
              onToggleMenu(run.id)
            }}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground transition hover:border-primary/18 hover:text-foreground"
          >
            {repeatingRunId === run.id ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <MoreHorizontal size={15} />
            )}
          </button>

          {isMenuOpen && (
            <div className="absolute right-0 top-full z-20 mt-2 w-44 rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]">
              <button
                type="button"
                onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                  event.stopPropagation()
                  onCloseMenu()
                  onRepeatRun(run)
                }}
                className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-foreground transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
              >
                <RotateCcw size={14} className="text-muted-foreground" />
                {t('scan.history.repeatRun')}
              </button>

              {canDelete ? (
                <button
                  type="button"
                  onClick={(event: ReactMouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation()
                    onCloseMenu()
                    onDeleteRun(run)
                  }}
                  className="flex w-full items-center gap-2 rounded-[12px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
                >
                  <Trash2 size={14} />
                  {t('scan.history.deleteRun')}
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
