import { Activity, AlertTriangle, Check, Circle, Clock, ShieldCheck } from 'lucide-react'
import type {
  AiDemoCockpitMetric,
  AiDemoCockpitSnapshot,
  AiDemoCockpitStepStatus,
} from './aiDemoCockpitModel'

const statusClasses: Record<AiDemoCockpitStepStatus, string> = {
  waiting: 'border-border/50 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground',
  running: 'border-primary/35 bg-[hsl(var(--primary)/0.08)] text-primary',
  done: 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.07)] text-[hsl(var(--tv-green))]',
  warning: 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.07)] text-[hsl(var(--tv-amber))]',
  error: 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.07)] text-[hsl(var(--tv-red))]',
}

const metricValueClasses: Record<NonNullable<AiDemoCockpitMetric['tone']>, string> = {
  neutral: 'text-foreground/78',
  positive: 'text-[hsl(var(--tv-green))]',
  warning: 'text-[hsl(var(--tv-amber))]',
  danger: 'text-[hsl(var(--tv-red))]',
}

const metricAccentClasses: Record<NonNullable<AiDemoCockpitMetric['tone']>, string> = {
  neutral: 'bg-border/60',
  positive: 'bg-[hsl(var(--tv-green)/0.72)]',
  warning: 'bg-[hsl(var(--tv-amber)/0.72)]',
  danger: 'bg-[hsl(var(--tv-red)/0.72)]',
}

const stepIcon = (status: AiDemoCockpitStepStatus) => {
  if (status === 'done') return <Check size={12} />
  if (status === 'warning') return <AlertTriangle size={12} />
  if (status === 'error') return <AlertTriangle size={12} />
  if (status === 'running') return <Clock size={12} />
  return <Circle size={10} />
}

const headerIcon = (status: AiDemoCockpitSnapshot['status']) => {
  if (status === 'complete') return <ShieldCheck size={14} />
  if (status === 'warning' || status === 'error') return <AlertTriangle size={14} />
  return <Activity size={14} />
}

const headerTone = (status: AiDemoCockpitSnapshot['status']) => {
  if (status === 'complete') return 'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.07)] text-[hsl(var(--tv-green))]'
  if (status === 'warning') return 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.07)] text-[hsl(var(--tv-amber))]'
  if (status === 'error') return 'border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.07)] text-[hsl(var(--tv-red))]'
  return 'border-primary/26 bg-[hsl(var(--primary)/0.07)] text-primary'
}

export function AiDemoCockpitCard({ snapshot }: { snapshot: AiDemoCockpitSnapshot }) {
  return (
    <div className="overflow-hidden rounded-lg border border-border/45 bg-[hsl(var(--surface-strong)/0.58)] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.025)]">
      <div className="flex items-start justify-between gap-3 border-b border-border/30 bg-[hsl(var(--surface)/0.22)] px-3 py-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-md border ${headerTone(snapshot.status)}`}>
            {headerIcon(snapshot.status)}
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/70">
              Research audit
            </div>
            <div className="mt-0.5 text-[12px] font-semibold text-foreground/90">{snapshot.title}</div>
            <div className="mt-0.5 truncate text-[10.5px] text-muted-foreground/76">{snapshot.subtitle}</div>
          </div>
        </div>
        <span className={`flex-shrink-0 rounded-md border px-2 py-1 text-[10px] font-semibold ${headerTone(snapshot.status)}`}>
          {snapshot.statusLabel}
        </span>
      </div>

      <div className="space-y-3 px-3 py-3">
        <div className="relative space-y-0.5 pl-5">
          <div className="absolute left-[8px] top-2 bottom-2 w-px bg-border/45" />
          {snapshot.steps.map((step, index) => (
            <div
              key={step.id}
              className={`relative rounded-md px-2.5 py-2 transition-colors ${
                index === snapshot.steps.length - 1 ? '' : 'border-b border-border/18'
              }`}
            >
              <span
                className={`absolute -left-[19px] top-2.5 flex h-4 w-4 items-center justify-center rounded-full border ${statusClasses[step.status]} ${
                  step.status === 'running' ? 'animate-pulse' : ''
                }`}
              >
                {stepIcon(step.status)}
              </span>
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11.5px] font-semibold text-foreground/88">{step.title}</div>
                  <div className="mt-0.5 truncate text-[10.5px] text-muted-foreground/74">{step.detail}</div>
                </div>
                <span className={`mt-0.5 flex-shrink-0 rounded-md border px-1.5 py-0.5 text-[9.5px] font-semibold capitalize ${statusClasses[step.status]}`}>
                  {step.status === 'done' ? 'passed' : step.status.replace('_', ' ')}
                </span>
              </div>
            </div>
          ))}
        </div>

        {snapshot.metrics && snapshot.metrics.length > 0 && (
          <div className="rounded-md border border-border/35 bg-[hsl(var(--surface-soft)/0.18)]">
            <div className="border-b border-border/25 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground/68">
              Validation delta
            </div>
            <div className="grid grid-cols-2 gap-px bg-border/18">
              {snapshot.metrics.map((metric) => {
                const tone = metric.tone ?? 'neutral'
                return (
                  <div
                    key={metric.label}
                    className="relative bg-[hsl(var(--surface-strong)/0.68)] px-2.5 py-2"
                  >
                    <span className={`absolute left-0 top-2 bottom-2 w-px rounded-full ${metricAccentClasses[tone]}`} />
                    <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-muted-foreground/62">
                      {metric.label}
                    </div>
                    <div className={`mt-0.5 font-mono text-[11px] tabular-nums ${metricValueClasses[tone]}`}>
                      {metric.before && metric.after ? `${metric.before} -> ${metric.after}` : metric.value}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {snapshot.note && (
          <div className="rounded-md border border-border/30 bg-[hsl(var(--surface)/0.2)] px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground/76">
            {snapshot.note}
          </div>
        )}
      </div>
    </div>
  )
}
