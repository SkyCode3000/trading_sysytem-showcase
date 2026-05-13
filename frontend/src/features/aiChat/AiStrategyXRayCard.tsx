import { AlertTriangle, CheckCircle2, Radar, ShieldAlert } from 'lucide-react'
import type { StrategyXRayHighlight, StrategyXRaySnapshot, StrategyXRayTone } from '../../lib/strategyXRay'

const toneClasses: Record<StrategyXRayTone, {
  text: string
  border: string
  bg: string
  dot: string
}> = {
  good: {
    text: 'text-[hsl(var(--tv-green))]',
    border: 'border-[hsl(var(--tv-green)/0.26)]',
    bg: 'bg-[hsl(var(--tv-green)/0.08)]',
    dot: 'bg-[hsl(var(--tv-green))]',
  },
  neutral: {
    text: 'text-primary',
    border: 'border-primary/25',
    bg: 'bg-primary/10',
    dot: 'bg-primary',
  },
  warning: {
    text: 'text-[hsl(var(--tv-amber))]',
    border: 'border-[hsl(var(--tv-amber)/0.24)]',
    bg: 'bg-[hsl(var(--tv-amber)/0.08)]',
    dot: 'bg-[hsl(var(--tv-amber))]',
  },
  danger: {
    text: 'text-[hsl(var(--tv-red))]',
    border: 'border-[hsl(var(--tv-red)/0.24)]',
    bg: 'bg-[hsl(var(--tv-red)/0.08)]',
    dot: 'bg-[hsl(var(--tv-red))]',
  },
}

const findingIcon = (tone: StrategyXRayTone) => {
  if (tone === 'good') return <CheckCircle2 size={14} />
  if (tone === 'danger') return <ShieldAlert size={14} />
  return <AlertTriangle size={14} />
}

export function AiStrategyXRayCard({
  snapshot,
  onFocusHighlight,
}: {
  snapshot: StrategyXRaySnapshot
  onFocusHighlight?: (highlight: StrategyXRayHighlight) => void
}) {
  const scoreTone = snapshot.score >= 75
    ? toneClasses.good
    : snapshot.score >= 55
      ? toneClasses.neutral
      : snapshot.score >= 35
        ? toneClasses.warning
        : toneClasses.danger

  return (
    <div className="overflow-hidden rounded-2xl border border-border/45 bg-[hsl(var(--surface-strong)/0.44)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04),0_16px_42px_hsl(var(--shadow)/0.16)]">
      <div className="border-b border-border/35 bg-[linear-gradient(135deg,hsl(var(--surface-soft)/0.44),hsl(var(--surface-strong)/0.28))] px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                <Radar size={15} />
              </span>
              <div>
                <div className="text-[13px] font-semibold text-foreground">Strategy X-Ray</div>
                <div className="text-[11px] text-muted-foreground">
                  {snapshot.symbol} / {snapshot.timeframe} diagnostic layer
                </div>
              </div>
            </div>
          </div>
          <div className={`rounded-xl border px-3 py-2 text-right ${scoreTone.border} ${scoreTone.bg}`}>
            <div className={`text-[18px] font-semibold tabular-nums ${scoreTone.text}`}>{snapshot.score}</div>
            <div className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground">score</div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${scoreTone.border} ${scoreTone.bg} ${scoreTone.text}`}>
            {snapshot.verdict}
          </span>
          <span className="text-[12px] text-foreground/75">{snapshot.summary}</span>
        </div>
      </div>

      <div className="space-y-3 px-4 py-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {snapshot.metrics.map((metric) => {
            const tone = toneClasses[metric.tone]
            return (
              <div key={metric.label} className={`rounded-xl border px-3 py-2 ${tone.border} ${tone.bg}`}>
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  {metric.label}
                </div>
                <div className={`mt-1 font-mono text-[13px] tabular-nums ${tone.text}`}>{metric.value}</div>
              </div>
            )
          })}
        </div>

        <div className="space-y-2">
          {snapshot.axes.map((axis) => {
            const tone = toneClasses[axis.tone]
            return (
              <div key={axis.id} className="grid grid-cols-[112px_1fr_34px] items-center gap-2 text-[11px]">
                <div className="truncate font-medium text-foreground/78">{axis.label}</div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.8)]">
                  <div
                    className={`h-full rounded-full ${tone.dot}`}
                    style={{ width: `${axis.score}%` }}
                  />
                </div>
                <div className={`text-right font-mono tabular-nums ${tone.text}`}>{axis.score}</div>
              </div>
            )
          })}
        </div>

        <div className="space-y-2">
          {snapshot.findings.slice(0, 4).map((item) => {
            const tone = toneClasses[item.tone]
            return (
              <div key={item.id} className={`rounded-xl border px-3 py-2 ${tone.border} ${tone.bg}`}>
                <div className={`flex items-center gap-2 text-[12px] font-semibold ${tone.text}`}>
                  {findingIcon(item.tone)}
                  <span>{item.title}</span>
                </div>
                <div className="mt-1 text-[11px] leading-relaxed text-foreground/72">{item.detail}</div>
                {item.action && (
                  <div className="mt-1.5 text-[11px] font-medium text-foreground/82">{item.action}</div>
                )}
              </div>
            )
          })}
        </div>

        {snapshot.highlights.length > 0 && (
          <div className="rounded-xl border border-border/35 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2">
            <button
              type="button"
              onClick={() => onFocusHighlight?.(snapshot.highlights[0])}
              className="mb-1.5 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground transition hover:text-foreground"
            >
              Chart overlay
            </button>
            <div className="flex flex-wrap gap-1.5">
              {snapshot.highlights.slice(0, 5).map((highlight) => {
                const tone = toneClasses[highlight.tone]
                return (
                  <button
                    key={highlight.id}
                    type="button"
                    onClick={() => onFocusHighlight?.(highlight)}
                    className={`rounded-full border px-2 py-1 text-[10px] font-medium transition hover:brightness-125 ${tone.border} ${tone.bg} ${tone.text}`}
                    title={`Focus ${highlight.label} on chart`}
                  >
                    {highlight.label}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border/25 bg-[hsl(var(--surface-soft)/0.16)] px-3 py-2 text-[10px] leading-relaxed text-muted-foreground">
          Local diagnostic from the current code and loaded backtest metrics. It does not launch extra scans or patches by itself.
        </div>
      </div>
    </div>
  )
}
