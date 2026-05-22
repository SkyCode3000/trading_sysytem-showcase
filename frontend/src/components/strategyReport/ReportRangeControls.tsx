import type { Dispatch, RefObject, SetStateAction } from 'react'
import { Calendar, ChevronDown, RefreshCw } from 'lucide-react'
import { cn } from '../../lib/cn'
import type { ReportRangeKey } from '../../lib/strategyReport'
import Input from '../ui/Input'
import { RANGE_OPTIONS } from './reportPanelRange'
import type {
  BacktestRunStatusText,
  ReportRunStatusText,
} from './reportPanelState'
import type { ReportTranslate } from './reportShared'

type ReportRangeControlsProps = {
  applyCustomRange: () => void
  applyRangeSelection: (rangeKey: ReportRangeKey) => void
  customRangeDraft: { from: string; to: string }
  isCustomRangeOpen: boolean
  isRangeMenuOpen: boolean
  openCustomRangeEditor: () => void
  rangeKey: ReportRangeKey
  rangeLabel: string
  rangeMenuRef: RefObject<HTMLDivElement>
  reportRunStatusText: ReportRunStatusText | null
  runStatusText: BacktestRunStatusText | null
  setCustomRangeDraft: Dispatch<SetStateAction<{ from: string; to: string }>>
  setIsCustomRangeOpen: Dispatch<SetStateAction<boolean>>
  setIsRangeMenuOpen: Dispatch<SetStateAction<boolean>>
  t: ReportTranslate
}

export default function ReportRangeControls({
  applyCustomRange,
  applyRangeSelection,
  customRangeDraft,
  isCustomRangeOpen,
  isRangeMenuOpen,
  openCustomRangeEditor,
  rangeKey,
  rangeLabel,
  rangeMenuRef,
  reportRunStatusText,
  runStatusText,
  setCustomRangeDraft,
  setIsCustomRangeOpen,
  setIsRangeMenuOpen,
  t,
}: ReportRangeControlsProps) {
  return (
    <div className="relative shrink-0 lg:justify-self-end" ref={rangeMenuRef}>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {runStatusText ? (
          <div className="inline-flex h-8 max-w-[190px] shrink-0 items-center gap-1.5 rounded-full border border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.56)] px-2.5 text-[10px] font-medium text-[hsl(var(--primary)/0.9)]">
            <RefreshCw size={11} className="shrink-0 animate-spin" />
            <span className="shrink-0 uppercase tracking-[0.08em] text-current/75">
              {t('report.status.backtest')}
            </span>
            <span className="truncate text-[10px] text-current/72">{runStatusText.meta}</span>
          </div>
        ) : null}
        {reportRunStatusText ? (
          <div
            className={cn(
              'inline-flex h-8 max-w-[220px] shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-medium',
              reportRunStatusText.tone === 'running'
                ? 'border-[hsl(var(--tv-blue)/0.18)] bg-[hsl(var(--surface-soft)/0.56)] text-[hsl(var(--tv-blue)/0.9)]'
                : reportRunStatusText.tone === 'error'
                  ? 'border-[hsl(var(--tv-red)/0.2)] bg-[hsl(var(--surface-soft)/0.56)] text-[hsl(var(--tv-red)/0.92)]'
                  : 'border-border/70 bg-[hsl(var(--surface-soft)/0.56)] text-foreground'
            )}
          >
            {reportRunStatusText.tone === 'running' ? (
              <RefreshCw size={11} className="shrink-0 animate-spin" />
            ) : null}
            <span className="shrink-0 uppercase tracking-[0.08em] text-current/75">
              {reportRunStatusText.tone === 'error'
                ? t('report.status.error')
                : reportRunStatusText.tone === 'ok'
                  ? t('report.status.ready')
                  : t('report.status.report')}
            </span>
            <span className="truncate text-[10px] text-current/72">{reportRunStatusText.meta}</span>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setIsRangeMenuOpen((prev) => !prev)}
          className="flex h-9 min-w-[214px] items-center justify-between gap-3 rounded-[12px] border border-border/80 bg-[hsl(var(--surface-soft)/0.45)] px-3 text-left transition hover:border-primary/24 hover:bg-[hsl(var(--surface-soft)/0.62)]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[9px] border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground">
              <Calendar size={13} />
            </div>
            <div className="min-w-0 truncate whitespace-nowrap text-[12px] font-medium text-foreground">
              {rangeLabel}
            </div>
          </div>
          <ChevronDown
            size={14}
            className={cn('shrink-0 text-muted-foreground transition', isRangeMenuOpen && 'rotate-180')}
          />
        </button>
      </div>

      {isRangeMenuOpen ? (
        <div className="absolute right-0 top-[calc(100%+8px)] z-30 w-[272px] rounded-[14px] border border-border/80 bg-[hsl(var(--panel-bg))] p-2 shadow-[0_16px_34px_hsl(var(--background)/0.34)]">
          {RANGE_OPTIONS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => applyRangeSelection(option.key)}
              className={cn(
                'flex w-full items-center justify-between rounded-[11px] px-3 py-2.5 text-left text-[13px] transition',
                option.key === rangeKey
                  ? 'bg-[hsl(var(--surface-soft)/0.82)] text-foreground'
                  : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground'
              )}
            >
              <span>{t(option.labelKey)}</span>
              {option.key === rangeKey ? (
                <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('report.range.active')}
                </span>
              ) : null}
            </button>
          ))}

          <div className="my-2 border-t border-border/70" />
          <button
            type="button"
            onClick={() => {
              if (isCustomRangeOpen) {
                setIsCustomRangeOpen(false)
                return
              }
              openCustomRangeEditor()
            }}
            className={cn(
              'flex w-full items-center justify-between rounded-[11px] px-3 py-2.5 text-left text-[13px] transition',
              rangeKey === 'custom'
                ? 'bg-[hsl(var(--surface-soft)/0.82)] text-foreground'
                : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.42)] hover:text-foreground'
            )}
          >
            <span>{t('report.range.custom')}</span>
            {rangeKey === 'custom' ? (
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {t('report.range.active')}
              </span>
            ) : null}
          </button>

          {isCustomRangeOpen ? (
            <div className="mt-2 rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.5)] p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  {t('report.range.from')}
                  <Input
                    type="date"
                    value={customRangeDraft.from}
                    onChange={(event) =>
                      setCustomRangeDraft((prev) => ({ ...prev, from: event.target.value }))
                    }
                    size="sm"
                    className="bg-[hsl(var(--surface-soft)/0.55)]"
                  />
                </label>
                <label className="flex flex-col gap-1 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  {t('report.range.to')}
                  <Input
                    type="date"
                    value={customRangeDraft.to}
                    onChange={(event) =>
                      setCustomRangeDraft((prev) => ({ ...prev, to: event.target.value }))
                    }
                    size="sm"
                    className="bg-[hsl(var(--surface-soft)/0.55)]"
                  />
                </label>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={applyCustomRange}
                  disabled={!customRangeDraft.from || !customRangeDraft.to}
                  className="rounded-[10px] border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-3 py-2 text-xs font-medium text-[hsl(var(--primary)/0.92)] transition disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {t('report.range.applyCustom')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomRangeOpen(false)}
                  className="rounded-[10px] border border-border/80 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground"
                >
                  {t('report.range.cancel')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
