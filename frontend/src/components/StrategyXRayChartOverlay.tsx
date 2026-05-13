import { EyeOff, X, Zap } from 'lucide-react'
import type { StrategyXRaySnapshot, StrategyXRayTone } from '../lib/strategyXRay'
import type { BacktestResult, OhlcvBar } from '../store/appStore'

type StrategyXRayChartOverlayProps = {
  bars: OhlcvBar[]
  result: BacktestResult | null
  snapshot: StrategyXRaySnapshot | null
  symbol: string
  timeframe: string
  onClose: () => void
}

const toneStyles: Record<StrategyXRayTone, { text: string; border: string; bg: string; line: string }> = {
  good: {
    text: 'text-[hsl(var(--tv-green))]',
    border: 'border-[hsl(var(--tv-green)/0.25)]',
    bg: 'bg-[hsl(var(--tv-green)/0.08)]',
    line: 'hsl(var(--tv-green) / 0.54)',
  },
  neutral: {
    text: 'text-primary',
    border: 'border-primary/25',
    bg: 'bg-primary/10',
    line: 'hsl(var(--primary) / 0.48)',
  },
  warning: {
    text: 'text-[hsl(var(--tv-amber))]',
    border: 'border-[hsl(var(--tv-amber)/0.25)]',
    bg: 'bg-[hsl(var(--tv-amber)/0.08)]',
    line: 'hsl(var(--tv-amber) / 0.5)',
  },
  danger: {
    text: 'text-[hsl(var(--tv-red))]',
    border: 'border-[hsl(var(--tv-red)/0.25)]',
    bg: 'bg-[hsl(var(--tv-red)/0.08)]',
    line: 'hsl(var(--tv-red) / 0.52)',
  },
}

const resolveHighlightPosition = (
  barIndex: number | undefined,
  bars: OhlcvBar[],
  result: BacktestResult | null,
) => {
  if (!Number.isFinite(barIndex) || bars.length < 2) return null
  const sourceOffset = result?.sourceBarIndexOffset ?? 0
  const resultBarsContextLength = result?.barsContextLength ?? bars.length
  const prependShift = Math.max(0, bars.length - resultBarsContextLength)
  const absoluteIndex = Math.round((barIndex ?? 0) + sourceOffset + prependShift)
  if (absoluteIndex < 0 || absoluteIndex >= bars.length) return null
  return `${(absoluteIndex / Math.max(1, bars.length - 1)) * 100}%`
}

export function StrategyXRayChartOverlay({
  bars,
  result,
  snapshot,
  symbol,
  timeframe,
  onClose,
}: StrategyXRayChartOverlayProps) {
  if (!snapshot) return null
  if (snapshot.symbol !== symbol || snapshot.timeframe !== timeframe) return null

  const weakestAxes = snapshot.axes
    .filter((axis) => axis.score < 65)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
  const topFindings = snapshot.findings.slice(0, 2)
  const scoreTone = snapshot.score >= 75
    ? toneStyles.good
    : snapshot.score >= 55
      ? toneStyles.neutral
      : snapshot.score >= 35
        ? toneStyles.warning
        : toneStyles.danger

  return (
    <>
      <div className="pointer-events-auto absolute bottom-4 left-4 z-30">
        <div className="flex items-center gap-2 rounded-2xl border border-primary/25 bg-[hsl(var(--surface)/0.86)] px-3 py-2 shadow-[0_16px_42px_hsl(var(--shadow)/0.34),inset_0_1px_0_hsl(0_0%_100%/0.04)] backdrop-blur-xl">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/35" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-foreground">AI overlay active</div>
            <div className="text-[10px] text-muted-foreground">Strategy X-Ray layer</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-1 inline-flex h-7 items-center gap-1.5 rounded-xl border border-border/55 bg-[hsl(var(--surface-soft)/0.28)] px-2 text-[10px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
            aria-label="Hide AI overlay layer"
          >
            <EyeOff size={12} />
            <span>Hide layer</span>
          </button>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-y-0 left-0 right-0 z-20 overflow-hidden">
        {snapshot.highlights.map((highlight, index) => {
          const left = resolveHighlightPosition(highlight.barIndex, bars, result)
          if (!left) return null
          const tone = toneStyles[highlight.tone]
          return (
            <div
              key={highlight.id}
              className="absolute top-0 h-full w-px"
              style={{
                left,
                background: `linear-gradient(180deg, transparent, ${tone.line} 16%, ${tone.line} 78%, transparent)`,
                boxShadow: `0 0 26px ${tone.line}`,
              }}
            >
              <div
                className={`absolute left-2 top-[18%] whitespace-nowrap rounded-full border px-2 py-1 text-[10px] font-semibold backdrop-blur-xl ${tone.border} ${tone.bg} ${tone.text}`}
                style={{ transform: `translateY(${index * 22}px)` }}
              >
                {highlight.label}
              </div>
            </div>
          )
        })}
      </div>

      <div className="pointer-events-auto absolute right-4 top-4 z-30 w-[min(360px,calc(100%-2rem))] overflow-hidden rounded-2xl border border-border/55 bg-[hsl(var(--surface)/0.9)] shadow-[0_22px_60px_hsl(var(--shadow)/0.4),inset_0_1px_0_hsl(0_0%_100%/0.04)] backdrop-blur-xl">
        <div className="border-b border-border/40 bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.45),hsl(var(--surface)/0.2))] px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                <Zap size={15} />
              </span>
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-foreground">Strategy X-Ray</div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {snapshot.symbol} / {snapshot.timeframe} visual diagnostic
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-muted-foreground transition hover:text-foreground"
              aria-label="Hide Strategy X-Ray"
            >
              <X size={14} />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${scoreTone.border} ${scoreTone.bg} ${scoreTone.text}`}>
              {snapshot.score} / {snapshot.verdict}
            </span>
            <span className="min-w-0 truncate text-[11px] text-foreground/72">{snapshot.summary}</span>
          </div>
        </div>

        <div className="space-y-3 px-4 py-3">
          {weakestAxes.length > 0 && (
            <div className="space-y-2">
              {weakestAxes.map((axis) => {
                const tone = toneStyles[axis.tone]
                return (
                  <div key={axis.id} className="grid grid-cols-[92px_1fr_30px] items-center gap-2 text-[11px]">
                    <div className="truncate font-medium text-foreground/76">{axis.label}</div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.72)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${axis.score}%`,
                          backgroundColor: tone.line,
                        }}
                      />
                    </div>
                    <div className={`text-right font-mono tabular-nums ${tone.text}`}>{axis.score}</div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="space-y-2">
            {topFindings.map((finding) => {
              const tone = toneStyles[finding.tone]
              return (
                <div key={finding.id} className={`rounded-xl border px-3 py-2 ${tone.border} ${tone.bg}`}>
                  <div className={`text-[11px] font-semibold ${tone.text}`}>{finding.title}</div>
                  <div className="mt-1 max-h-10 overflow-hidden text-[11px] leading-relaxed text-foreground/70">
                    {finding.detail}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </>
  )
}
