import { CheckCircle2, Circle, Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'
import { ACTIVE_RUN_PIPELINE_STAGES } from './gridOptimizerActiveRunModel'

type GridOptimizerActiveRunPipelineProps = {
  activeStageIndex: number
  stageProgress: number
}

function PipelineSegments({
  activeStageIndex,
  stageProgress,
}: GridOptimizerActiveRunPipelineProps) {
  return (
    <div className="mt-4 overflow-hidden rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] p-1.5">
      <div className="flex h-3 gap-1.5">
        {ACTIVE_RUN_PIPELINE_STAGES.map((stage, index) => {
          const fill = index < activeStageIndex ? 100 : index === activeStageIndex ? stageProgress : 0
          return (
            <div
              key={stage.label}
              className="min-w-6 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]"
              style={{ flexGrow: stage.weight, flexBasis: 0 }}
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-500',
                  index < activeStageIndex &&
                    'bg-[linear-gradient(90deg,hsl(var(--tv-green)),hsl(var(--tv-green)/0.72))]',
                  index === activeStageIndex &&
                    'bg-[linear-gradient(90deg,hsl(var(--tv-blue)),hsl(var(--primary)))]',
                )}
                style={{ width: `${fill}%` }}
              />
            </div>
          )
        })}
      </div>
      <div className="mt-2 grid grid-cols-[10fr_16fr_8fr_54fr_12fr] gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {ACTIVE_RUN_PIPELINE_STAGES.map((stage, index) => (
          <span
            key={stage.label}
            className={cn(
              'min-w-0 truncate',
              index === activeStageIndex && 'text-[hsl(var(--primary)/0.95)]',
              index < activeStageIndex && 'text-[hsl(var(--tv-green))]',
            )}
          >
            {stage.label}
          </span>
        ))}
      </div>
    </div>
  )
}

function PipelinePhaseList({
  activeStageIndex,
  stageProgress,
}: GridOptimizerActiveRunPipelineProps) {
  return (
    <div className="mt-4 grid gap-2">
      {ACTIVE_RUN_PIPELINE_STAGES.map((stage, index) => {
        const state =
          index < activeStageIndex ? 'done' : index === activeStageIndex ? 'active' : 'pending'
        const progressLabel =
          state === 'done' ? 'Complete' : state === 'active' ? `${Math.round(stageProgress)}%` : 'Waiting'
        return (
          <div
            key={stage.label}
            className={cn(
              'rounded-[14px] border px-3 py-3 transition',
              state === 'done' &&
                'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.07)]',
              state === 'active' &&
                'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.09)] shadow-[0_10px_24px_hsl(var(--primary)/0.05)]',
              state === 'pending' &&
                'border-border/45 bg-[hsl(var(--surface-soft)/0.08)]',
            )}
          >
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
                  state === 'done' &&
                    'border-[hsl(var(--tv-green)/0.36)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]',
                  state === 'active' &&
                    'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary)/0.95)]',
                  state === 'pending' &&
                    'border-border/55 bg-[hsl(var(--surface-soft)/0.12)] text-muted-foreground',
                )}
              >
                {state === 'done' ? (
                  <CheckCircle2 size={15} />
                ) : state === 'active' ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Circle size={15} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-foreground">{stage.label}</span>
                  <span
                    className={cn(
                      'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                      state === 'done' &&
                        'border-[hsl(var(--tv-green)/0.26)] text-[hsl(var(--tv-green))]',
                      state === 'active' &&
                        'border-[hsl(var(--primary)/0.28)] text-[hsl(var(--primary)/0.95)]',
                      state === 'pending' &&
                        'border-border/55 text-muted-foreground',
                    )}
                  >
                    {progressLabel}
                  </span>
                </div>
                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                  {stage.detail}
                </div>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function GridOptimizerActiveRunPipeline({
  activeStageIndex,
  stageProgress,
}: GridOptimizerActiveRunPipelineProps) {
  return (
    <>
      <PipelineSegments activeStageIndex={activeStageIndex} stageProgress={stageProgress} />
      <PipelinePhaseList activeStageIndex={activeStageIndex} stageProgress={stageProgress} />
    </>
  )
}
