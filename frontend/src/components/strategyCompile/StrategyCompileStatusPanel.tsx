import type { StrategyCompileStatus } from '../../lib/api'

const formatTimestamp = (value?: number | null) => {
  if (!value) return '-'
  return new Date(value).toLocaleString()
}

const formatPercent = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

const stageLabel = (stage: string) => {
  switch (stage) {
    case 'queued':
      return 'Queued'
    case 'compiling_ir':
      return 'Compiling IR'
    case 'persisting_ir':
      return 'Saving IR'
    case 'checking_cuda_support':
      return 'Checking CUDA'
    case 'prewarming_cuda':
      return 'Building CUDA kernels'
    case 'prewarming_cuda_full':
      return 'Building CUDA full kernel'
    case 'prewarming_cuda_summary':
      return 'Building CUDA summary kernel'
    case 'prewarming_cuda_summary_no_drawdown':
      return 'Building CUDA summary kernel without drawdown'
    case 'finalizing_artifacts':
      return 'Finalizing artifacts'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    default:
      return stage
  }
}

export default function StrategyCompileStatusPanel({
  title,
  status,
  artifacts,
  isLoading,
  error,
}: {
  title?: string
  status: StrategyCompileStatus | null
  artifacts: Array<{
    id: string
    label: string
    kind: string
    file_name: string
    size_bytes: number
    href: string
  }>
  isLoading: boolean
  error: string | null
}) {
  if (!status && !isLoading && !error) return null

  const progressValue =
    typeof status?.progress === 'number' ? Math.max(0, Math.min(1, status.progress)) : null
  const progressLabel = formatPercent(status?.progress)

  return (
    <div className="rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-muted-foreground/80">
            {title ?? 'Compile Status'}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.56)] px-2.5 py-1 text-[11px] font-medium text-foreground">
              {status ? status.status : isLoading ? 'loading' : 'idle'}
            </div>
            <div className="text-sm font-medium text-foreground">
              {status ? stageLabel(status.stage) : isLoading ? 'Loading compile state...' : 'No compile state'}
            </div>
          </div>
        </div>
        <div className="text-right text-[11px] text-muted-foreground">
          <div>Updated: {formatTimestamp(status?.updated_at)}</div>
          {status?.finished_at ? <div>Finished: {formatTimestamp(status.finished_at)}</div> : null}
        </div>
      </div>

      {status?.message ? <div className="mt-3 text-sm text-foreground/90">{status.message}</div> : null}
      {error ? <div className="mt-3 text-sm text-red-400">{error}</div> : null}
      {status?.error ? <div className="mt-3 text-sm text-red-400">{status.error}</div> : null}

      {progressValue !== null ? (
        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>Progress</span>
            <span>{progressLabel}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.6)]">
            <div
              className="h-full rounded-full bg-[hsl(var(--primary))] transition-all duration-300"
              style={{ width: `${progressValue * 100}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="mt-4 grid gap-2 text-[12px] text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">Version</div>
          <div className="mt-1 text-foreground">{status?.version ?? '-'}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">IR</div>
          <div className="mt-1 text-foreground">{status?.ir_id ?? '-'}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">CUDA</div>
          <div className="mt-1 text-foreground">
            {status ? (status.cuda_ready ? 'Ready' : status.cuda_reason ?? 'Not ready') : '-'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground/70">Artifacts</div>
          <div className="mt-1 text-foreground">{artifacts.length}</div>
        </div>
      </div>

      {artifacts.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {artifacts.map((artifact) => (
            <a
              key={artifact.id}
              href={artifact.href}
              className="inline-flex min-h-[34px] items-center rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.56)] px-3 text-[12px] font-medium text-foreground transition hover:border-[hsl(var(--primary)/0.45)] hover:text-[hsl(var(--primary))]"
            >
              {artifact.label}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  )
}
