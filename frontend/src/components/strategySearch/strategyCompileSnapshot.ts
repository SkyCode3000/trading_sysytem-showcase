import type { StrategyCompileStatus } from '../../lib/api'
import type { ChipTone, StrategyCompileSnapshot } from './strategySearchTypes'

const formatBytes = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  if (value < 1024) return `${value} B`
  const kb = value / 1024
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`
  const mb = kb / 1024
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

const formatPercent = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

const shortHash = (value?: string | null) => {
  if (!value) return null
  return value.length <= 10 ? value : value.slice(0, 8)
}

const stageLabel = (value?: string | null) => {
  if (!value) return 'Idle'
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const formatUpdatedAt = (timestamp?: number | null) => {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return null
  const diffMs = Date.now() - timestamp
  const minutes = Math.max(0, Math.floor(diffMs / 60000))
  if (minutes < 1) return 'updated just now'
  if (minutes < 60) return `updated ${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `updated ${hours}h ago`
  const days = Math.floor(hours / 24)
  return `updated ${days}d ago`
}

const findArtifact = (
  status: StrategyCompileStatus | null,
  kernelFlavor: 'exact' | 'fast',
  kind: 'cu' | 'ptx',
) =>
  status?.artifacts.find(
    (artifact) => artifact.kind === kind && (artifact.kernel_flavor ?? 'exact') === kernelFlavor,
  ) ?? null

export const toneChipClassName = (tone: ChipTone) => {
  switch (tone) {
    case 'ok':
      return 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.88)] text-[hsl(var(--primary)/0.92)]'
    case 'running':
      return 'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
    case 'warn':
      return 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--surface-soft)/0.46)] text-foreground/86'
    case 'error':
      return 'border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]'
    default:
      return 'border-border/70 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground'
  }
}

const buildKernelDetails = (
  status: StrategyCompileStatus | null,
  kernelFlavor: 'exact' | 'fast',
): Array<{ label: string; value: string }> => {
  const kernel = findArtifact(status, kernelFlavor, 'cu')
  if (!kernel) return []

  const rows: Array<{ label: string; value: string | null }> = [
    { label: 'CU', value: formatBytes(kernel.size_bytes) },
    { label: 'Entry', value: kernel.entry_point ?? null },
    {
      label: 'Regs',
      value:
        typeof kernel.register_count === 'number' && Number.isFinite(kernel.register_count)
          ? String(kernel.register_count)
          : null,
    },
    {
      label: 'Threads',
      value:
        typeof kernel.max_threads_per_block === 'number' &&
        Number.isFinite(kernel.max_threads_per_block)
          ? String(kernel.max_threads_per_block)
          : null,
    },
    {
      label: 'Vars',
      value:
        typeof kernel.variable_count === 'number' && Number.isFinite(kernel.variable_count)
          ? String(kernel.variable_count)
          : null,
    },
    {
      label: 'Hist',
      value:
        typeof kernel.hist_depth === 'number' && Number.isFinite(kernel.hist_depth)
          ? String(kernel.hist_depth)
          : null,
    },
    {
      label: 'Slots',
      value:
        typeof kernel.hist_slot_count === 'number' && Number.isFinite(kernel.hist_slot_count)
          ? String(kernel.hist_slot_count)
          : null,
    },
    {
      label: 'TA state',
      value:
        typeof kernel.ta_state_doubles === 'number' && Number.isFinite(kernel.ta_state_doubles)
          ? String(kernel.ta_state_doubles)
          : null,
    },
    {
      label: 'Metrics',
      value:
        typeof kernel.metric_count === 'number' && Number.isFinite(kernel.metric_count)
          ? String(kernel.metric_count)
          : null,
    },
  ]

  return rows.filter((row): row is { label: string; value: string } => Boolean(row.value))
}

export const buildCompileSnapshot = (
  status: StrategyCompileStatus | null,
  isLoading: boolean,
  loadError: string | null,
): StrategyCompileSnapshot => {
  if (!status) {
    if (isLoading) {
      return {
        status: null,
        compactChips: [{ label: 'Loading compile diagnostics', tone: 'running' }],
        diagnosticChips: [{ label: 'Loading compile diagnostics', tone: 'running' }],
        exactDetails: [],
        fastDetails: [],
        summary: 'Fetching IR and GPU readiness metadata for saved strategies.',
      }
    }
    if (loadError) {
      return {
        status: null,
        compactChips: [{ label: 'Compile diagnostics unavailable', tone: 'error' }],
        diagnosticChips: [{ label: 'Compile diagnostics unavailable', tone: 'error' }],
        exactDetails: [],
        fastDetails: [],
        summary: loadError,
      }
    }
    return {
      status: null,
      compactChips: [{ label: 'Compile pipeline idle', tone: 'muted' }],
      diagnosticChips: [{ label: 'Compile pipeline idle', tone: 'muted' }],
      exactDetails: [],
      fastDetails: [],
      summary: 'No saved compile diagnostics are available for this strategy yet.',
    }
  }

  const exactCu = findArtifact(status, 'exact', 'cu')
  const fastCu = findArtifact(status, 'fast', 'cu')
  const preferredKernel = exactCu ?? fastCu
  const chips: Array<{ label: string; tone: ChipTone }> = []

  chips.push({ label: `v${status.version}`, tone: 'muted' })

  const irToken = shortHash(status.ir_hash ?? status.ir_id)
  if (irToken) {
    chips.push({ label: `IR ${irToken}`, tone: 'muted' })
  }

  const isRunning = status.status === 'queued' || status.status === 'running'
  chips.push({
    label: isRunning
      ? 'GPU exact building'
      : status.cuda_ready
        ? 'GPU exact ready'
        : status.cuda_reason
          ? 'GPU exact blocked'
          : 'GPU exact pending',
    tone: isRunning ? 'running' : status.cuda_ready ? 'ok' : status.cuda_reason ? 'error' : 'warn',
  })
  chips.push({
    label: isRunning
      ? 'GPU fast building'
      : status.cuda_fast_ready
        ? 'GPU fast ready'
        : status.cuda_fast_reason
          ? 'GPU fast blocked'
          : 'GPU fast pending',
    tone: isRunning
      ? 'running'
      : status.cuda_fast_ready
        ? 'ok'
        : status.cuda_fast_reason
          ? 'error'
          : 'warn',
  })

  const exactSize = formatBytes(exactCu?.size_bytes)
  if (exactSize) {
    chips.push({ label: `Exact ${exactSize}`, tone: 'muted' })
  }
  const fastSize = formatBytes(fastCu?.size_bytes)
  if (fastSize) {
    chips.push({ label: `Fast ${fastSize}`, tone: 'muted' })
  }

  if (preferredKernel?.register_count) {
    chips.push({ label: `${preferredKernel.register_count} regs`, tone: 'muted' })
  }
  if (preferredKernel?.max_threads_per_block) {
    chips.push({ label: `${preferredKernel.max_threads_per_block} thr`, tone: 'muted' })
  }
  if (preferredKernel?.hist_depth) {
    chips.push({ label: `${preferredKernel.hist_depth} hist`, tone: 'muted' })
  }
  if (preferredKernel?.hist_slot_count) {
    chips.push({ label: `${preferredKernel.hist_slot_count} slots`, tone: 'muted' })
  }
  if (preferredKernel?.variable_count) {
    chips.push({ label: `${preferredKernel.variable_count} vars`, tone: 'muted' })
  }
  if (preferredKernel?.metric_count) {
    chips.push({ label: `${preferredKernel.metric_count} metrics`, tone: 'muted' })
  }

  const progressLabel = formatPercent(status.progress)
  const updatedLabel = formatUpdatedAt(status.updated_at)
  const summary = isRunning
    ? [stageLabel(status.stage), progressLabel, status.message]
        .filter((item): item is string => Boolean(item))
        .join(' · ')
    : status.error ??
      status.cuda_reason ??
      status.cuda_fast_reason ??
      status.message ??
      updatedLabel ??
      'Saved compile diagnostics are ready.'

  return {
    status,
    compactChips: chips.filter((_, index) => index < 4),
    diagnosticChips: chips,
    exactDetails: buildKernelDetails(status, 'exact'),
    fastDetails: buildKernelDetails(status, 'fast'),
    summary,
  }
}
