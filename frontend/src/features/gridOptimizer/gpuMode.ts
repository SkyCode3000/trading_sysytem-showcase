import type { TranslationKey } from '../../i18n'
import type { GpuModeStatus } from './types'

type OptimizerTranslate = (key: TranslationKey, values?: Record<string, string | number>) => string

export const buildGpuModeStatus = (reason: string | null | undefined, t: OptimizerTranslate): GpuModeStatus => {
  const rawReason = reason?.trim()
  if (!rawReason) {
    return {
      disabled: true,
      summary: t('scan.gpu.compatUncheckedSummary'),
      details: [t('scan.gpu.compatUncheckedDetails')],
    }
  }

  const normalized = rawReason.toLowerCase()
  if (normalized.includes('gpu adapter not available')) {
    return {
      disabled: true,
      summary: t('scan.gpu.unavailableSummary'),
      details: [
        t('scan.gpu.unavailableDetailsDevice'),
        t('scan.gpu.unavailableDetailsEnvironment'),
        t('scan.gpu.backendReason', { reason: rawReason }),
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
      summary: t('scan.gpu.strategyOnlySummary'),
      details: [
        t('scan.gpu.strategyOnlyDetailsRecognized'),
        t('scan.gpu.strategyOnlyDetailsMetadata'),
        t('scan.gpu.backendReason', { reason: rawReason }),
      ],
    }
  }

  if (normalized.includes('script is not supported by the universal cuda vm runtime')) {
    return {
      disabled: true,
      summary: t('scan.gpu.unsupportedConstructsSummary'),
      details: [
        t('scan.gpu.unsupportedConstructsDetailsKernel'),
        t('scan.gpu.unsupportedConstructsDetailsFeatures'),
        t('scan.gpu.unsupportedConstructsDetailsCpu'),
        t('scan.gpu.backendReason', { reason: rawReason }),
      ],
    }
  }

  if (normalized.includes('failed to build universal cuda vm kernel')) {
    return {
      disabled: true,
      summary: t('scan.gpu.kernelBuildFailedSummary'),
      details: [
        t('scan.gpu.kernelBuildFailedDetailsStage'),
        t('scan.gpu.kernelBuildFailedDetailsLimit'),
        t('scan.gpu.backendReason', { reason: rawReason }),
      ],
    }
  }

  if (normalized.includes('checking cuda compatibility')) {
    return {
      disabled: true,
      summary: t('scan.gpu.checkingCompatibilitySummary'),
      details: [
        t('scan.gpu.checkingCompatibilityDetails'),
      ],
    }
  }

  return {
    disabled: true,
    summary: t('scan.gpu.executionUnavailableSummary'),
    details: [
      t('scan.gpu.executionUnavailableDetails'),
      t('scan.gpu.backendReason', { reason: rawReason }),
    ],
  }
}
