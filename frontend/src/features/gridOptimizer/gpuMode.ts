import type { GpuModeStatus } from './types'

export const buildGpuModeStatus = (reason?: string | null): GpuModeStatus => {
  const rawReason = reason?.trim()
  if (!rawReason) {
    return {
      disabled: true,
      summary: 'CUDA compatibility has not been checked yet',
      details: ['The optimizer has not received a GPU compatibility result from the backend yet.'],
    }
  }

  const normalized = rawReason.toLowerCase()
  if (normalized.includes('gpu adapter not available')) {
    return {
      disabled: true,
      summary: 'CUDA is unavailable on the backend host',
      details: [
        'The backend did not detect a usable NVIDIA CUDA device for GPU execution.',
        'This is an environment issue, not a problem in the strategy code.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (
    normalized.includes('supports strategy backtests only') ||
    normalized.includes('strategy kernels only') ||
    normalized.includes('requires strategy() metadata')
  ) {
    return {
      disabled: true,
      summary: 'Only Pine strategies can run on CUDA',
      details: [
        'The current script is not recognized as a valid strategy for the CUDA optimizer path.',
        'GPU execution requires a script with `strategy(...)` metadata and actual strategy execution logic.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('strategy is not supported by the universal cuda vm runtime')) {
    return {
      disabled: true,
      summary: 'This strategy uses constructs not supported by the current CUDA runtime',
      details: [
        'The script compiles, but the universal CUDA VM cannot build a valid GPU kernel for it.',
        'In practice this usually means the code contains language features or runtime behavior that are still unsupported on the GPU path.',
        'The optimizer will continue to work on CPU, but this strategy cannot currently be calculated on CUDA.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('failed to build universal cuda vm kernel')) {
    return {
      disabled: true,
      summary: 'The backend failed to build a CUDA kernel for this strategy',
      details: [
        'The strategy reached the GPU compilation stage, but kernel generation failed.',
        'This usually means an unsupported operation or an internal limitation in the current CUDA backend.',
        `Backend reason: ${rawReason}`,
      ],
    }
  }

  if (normalized.includes('checking cuda compatibility')) {
    return {
      disabled: true,
      summary: 'Checking CUDA compatibility...',
      details: [
        'The frontend is compiling the strategy and asking the backend whether this code can run on the CUDA optimizer path.',
      ],
    }
  }

  return {
    disabled: true,
    summary: 'GPU execution is unavailable for this strategy',
    details: [
      'The backend rejected this strategy for the current GPU execution path.',
      `Backend reason: ${rawReason}`,
    ],
  }
}
