import type {
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRange,
  OptimizerRelativeRangeUnit,
  OptimizerSchedule,
} from '../../lib/api'
import type { TranslationKey } from '../../i18n'
import { formatDateTimeDisplay, toLocalDateInput } from './dateTime'

type TFunction = (key: TranslationKey, values?: Record<string, string | number>) => string

const humanizeFallback = (value?: string | null) =>
  value
    ? value
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : '--'

export const formatOptimizerExecutionModeLabel = (
  t: TFunction,
  value: OptimizerExecutionMode | string,
) => {
  switch (value) {
    case 'cpu_adaptive':
      return t('scan.executionMode.cpuAdaptive')
    case 'cpu':
      return t('scan.executionMode.cpuExact')
    case 'gpu_fast':
      return t('scan.executionMode.gpuFast')
    case 'gpu_full_parity':
      return t('scan.executionMode.gpuExact')
    default:
      return value
  }
}

export const formatOptimizerSortLabel = (t: TFunction, value: string) => {
  switch (value) {
    case 'total_return':
      return t('scan.sort.return')
    case 'sharpe':
      return t('scan.sort.sharpe')
    case 'profit_factor':
      return t('scan.sort.profitFactor')
    case 'win_rate':
      return t('scan.sort.winRate')
    case 'min_drawdown':
      return t('scan.sort.minDrawdown')
    default:
      return value
  }
}

export const formatAdaptiveQualityLabel = (
  t: TFunction,
  value: OptimizerAdaptiveQualityPolicy,
) => {
  switch (value) {
    case 'off':
      return t('scan.quality.off')
    case 'auto':
      return t('scan.quality.auto')
    case 'verified':
      return t('scan.quality.verified')
    default:
      return value
  }
}

export const formatOptimizerAdaptiveLabel = (t: TFunction, value?: string | null) => {
  switch (value) {
    case 'used':
      return t('scan.adaptive.used')
    case 'generated':
      return t('scan.adaptive.generated')
    case 'ready':
    case 'compatible':
      return t('scan.adaptive.ready')
    case 'skipped':
      return t('scan.adaptive.skipped')
    case 'not_matched':
      return t('scan.adaptive.notMatched')
    default:
      return humanizeFallback(value)
  }
}

export const formatLookbackUnitLabel = (
  t: TFunction,
  value: OptimizerRelativeRangeUnit,
) => {
  switch (value) {
    case 'hour':
      return t('scan.lookback.hours')
    case 'day':
      return t('scan.lookback.days')
    case 'week':
      return t('scan.lookback.weeks')
    case 'month':
      return t('scan.lookback.months')
    default:
      return value
  }
}

export const formatLookbackUnitShortLabel = (
  t: TFunction,
  value: OptimizerRelativeRangeUnit,
) => {
  switch (value) {
    case 'hour':
      return t('scan.lookback.hourShort')
    case 'day':
      return t('scan.lookback.dayShort')
    case 'week':
      return t('scan.lookback.weekShort')
    case 'month':
      return t('scan.lookback.monthShort')
    default:
      return value
  }
}

export const formatScheduleWeekdayLabel = (t: TFunction, value: number) => {
  switch (value) {
    case 1:
      return t('scan.weekday.mon')
    case 2:
      return t('scan.weekday.tue')
    case 3:
      return t('scan.weekday.wed')
    case 4:
      return t('scan.weekday.thu')
    case 5:
      return t('scan.weekday.fri')
    case 6:
      return t('scan.weekday.sat')
    case 7:
      return t('scan.weekday.sun')
    default:
      return String(value)
  }
}

export const formatOptimizerStatusLabel = (t: TFunction, status: string) => {
  switch (status) {
    case 'queued':
      return t('scan.status.queued')
    case 'running':
      return t('scan.status.running')
    case 'canceling':
      return t('scan.status.canceling')
    case 'completed':
      return t('scan.status.completed')
    case 'failed':
      return t('scan.status.failed')
    case 'canceled':
      return t('scan.status.canceled')
    default:
      return status
  }
}

export const formatOptimizerStageLabel = (t: TFunction, stage?: string | null) => {
  switch (stage) {
    case 'resuming':
      return t('scan.stage.resuming')
    case 'compiling_script':
      return t('scan.stage.compilingScript')
    case 'building_parameter_grid':
      return t('scan.stage.buildingParameterGrid')
    case 'loading_market_data':
      return t('scan.stage.loadingMarketData')
    case 'warming_up_gpu':
      return t('scan.stage.warmingGpu')
    case 'gpu_scanning':
      return t('scan.stage.gpuScanning')
    case 'cpu_scanning':
      return t('scan.stage.cpuScanning')
    case 'cpu_adaptive_scanning':
      return t('scan.stage.cpuAdaptiveScanning')
    case 'reranking_shortlist':
      return t('scan.stage.rerankingShortlist')
    case 'finalizing_results':
      return t('scan.stage.finalizingResults')
    default:
      return t('scan.stage.working')
  }
}

export const formatOptimizerTriggerLabel = (
  t: TFunction,
  triggerSource?: string | null,
) => (triggerSource === 'scheduled' ? t('scan.trigger.scheduled') : t('scan.trigger.manual'))

export const formatDateRangeLabelLocalized = (
  t: TFunction,
  range?: { from: number; to: number } | null,
  lookback?: OptimizerRelativeRange | null,
) => {
  if (lookback && Number.isFinite(lookback.amount) && lookback.amount > 0) {
    return t('scan.range.lastCompact', {
      amount: lookback.amount,
      unit: formatLookbackUnitShortLabel(t, lookback.unit),
    })
  }
  if (!range?.from || !range?.to) return t('scan.common.openRange')
  return `${formatDateTimeDisplay(toLocalDateInput(range.from))} - ${formatDateTimeDisplay(
    toLocalDateInput(range.to),
  )}`
}

export const formatScheduleCadenceLabel = (t: TFunction, schedule: OptimizerSchedule) => {
  if (schedule.cadence.type === 'interval') {
    const everyMinutes = schedule.cadence.every_minutes
    if (everyMinutes % 60 === 0) {
      const hours = everyMinutes / 60
      return hours === 1
        ? t('scan.schedule.everyHour')
        : t('scan.schedule.everyHours', { count: hours })
    }
    return t('scan.schedule.everyMinutes', { count: everyMinutes })
  }

  const time = `${String(schedule.cadence.hour).padStart(2, '0')}:${String(
    schedule.cadence.minute,
  ).padStart(2, '0')}`
  if (schedule.cadence.type === 'daily') {
    return t('scan.schedule.dailyAt', { time })
  }
  return t('scan.schedule.weeklyAt', {
    days: schedule.cadence.weekdays
      .map((value) => formatScheduleWeekdayLabel(t, value))
      .join(', '),
    time,
  })
}

export const formatScheduleNextRunLabel = (t: TFunction, value?: number | null) => {
  if (!value) return t('scan.schedule.paused')
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}
