import { Activity, AlertTriangle, Check, Circle, Clock, ShieldCheck, Sparkles } from 'lucide-react'
import type {
  AiDemoCockpitMetric,
  AiDemoCockpitSnapshot,
  AiDemoCockpitStepStatus,
} from './aiDemoCockpitModel'

const statusClasses: Record<AiDemoCockpitStepStatus, string> = {
  waiting: 'border-border/45 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
  running: 'border-primary/28 bg-primary/10 text-primary',
  done: 'border-[hsl(var(--tv-green)/0.22)] bg-[hsl(var(--tv-green)/0.09)] text-[hsl(var(--tv-green))]',
  warning: 'border-[hsl(var(--tv-amber)/0.26)] bg-[hsl(var(--tv-amber)/0.09)] text-[hsl(var(--tv-amber))]',
  error: 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
}

const metricToneClasses: Record<NonNullable<AiDemoCockpitMetric['tone']>, string> = {
  neutral: 'border-border/45 bg-[hsl(var(--surface-soft)/0.28)] text-foreground/78',
  positive: 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]',
  warning: 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]',
  danger: 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]',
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
  if (status === 'armed') return <Sparkles size={14} />
  return <Activity size={14} />
}

const headerTone = (status: AiDemoCockpitSnapshot['status']) => {
  if (status === 'complete') return 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
  if (status === 'warning') return 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--tv-amber)/0.08)] text-[hsl(var(--tv-amber))]'
  if (status === 'error') return 'border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.08)] text-[hsl(var(--tv-red))]'
  return 'border-primary/25 bg-primary/10 text-primary'
}

export function AiDemoCockpitCard({ snapshot }: { snapshot: AiDemoCockpitSnapshot }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/40 bg-[linear-gradient(180deg,hsl(var(--surface-strong)/0.72),hsl(var(--surface-soft)/0.34))] shadow-[inset_0_1px_0_hsl(0_0%_100%/0.035)]">
      <div className="flex items-start justify-between gap-3 border-b border-border/30 px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={`flex h-6 w-6 items-center justify-center rounded-lg border ${headerTone(snapshot.status)}`}>
              {headerIcon(snapshot.status)}
            </span>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold text-foreground/90">{snapshot.title}</div>
              <div className="truncate text-[10.5px] text-muted-foreground/78">{snapshot.subtitle}</div>
            </div>
          </div>
        </div>
        <span className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${headerTone(snapshot.status)}`}>
          {snapshot.statusLabel}
        </span>
      </div>

      <div className="space-y-2.5 px-3 py-3">
        <div className="grid gap-1.5">
          {snapshot.steps.map((step) => (
            <div
              key={step.id}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 transition-colors ${statusClasses[step.status]}`}
            >
              <span className={step.status === 'running' ? 'animate-pulse' : undefined}>
                {stepIcon(step.status)}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[11px] font-semibold">{step.title}</div>
                <div className="truncate text-[10.5px] opacity-75">{step.detail}</div>
              </div>
            </div>
          ))}
        </div>

        {snapshot.metrics && snapshot.metrics.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5">
            {snapshot.metrics.map((metric) => (
              <div
                key={metric.label}
                className={`rounded-lg border px-2.5 py-2 ${metricToneClasses[metric.tone ?? 'neutral']}`}
              >
                <div className="text-[10px] font-semibold uppercase text-foreground/50">{metric.label}</div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums">
                  {metric.before && metric.after ? `${metric.before} -> ${metric.after}` : metric.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {snapshot.note && (
          <div className="rounded-lg border border-border/35 bg-[hsl(var(--surface-soft)/0.22)] px-2.5 py-2 text-[10.5px] leading-relaxed text-muted-foreground/82">
            {snapshot.note}
          </div>
        )}
      </div>
    </div>
  )
}
