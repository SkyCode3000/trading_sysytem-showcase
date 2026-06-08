import type { Plan, PlanStep } from './types'

export default function PlanView({ plan }: { plan: Plan }) {
  const statusIcon = (status: PlanStep['status']) => {
    if (status === 'done') return <span className="font-mono text-[hsl(var(--tv-green))]">[x]</span>
    if (status === 'in_progress') return <span className="animate-pulse font-mono text-primary">[&gt;]</span>
    return <span className="font-mono text-muted-foreground/50">[ ]</span>
  }

  return (
    <div className="mt-2 rounded-xl border border-primary/20 bg-[hsl(var(--primary)/0.05)] px-3 py-2">
      <div className="mb-1.5 text-[11px] font-semibold text-primary/80">{plan.title}</div>
      <div className="space-y-1">
        {plan.steps.map((step, index) => (
          <div
            key={index}
            className={`flex items-center gap-2 text-[12px] ${step.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground/85'}`}
          >
            {statusIcon(step.status)}
            <span>{step.title}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
