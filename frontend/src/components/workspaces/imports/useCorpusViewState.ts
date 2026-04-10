import { useMemo } from 'react'
import type { TradingViewIgnoredAttempt, TradingViewImportedStrategy } from '../../../lib/api'
import {
  IMPORT_ROW_HEIGHT,
  VIRTUAL_OVERSCAN,
  compareIgnoredAttempts,
  compareImports,
  getCpuGpuExactParityStatus,
  getCpuGpuFastParityStatus,
  getDebugFocusMatch,
  getHealthFilterMatch,
  isHealthy,
  isPending,
  normalizeDebugCheckStatus,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type VisibleCorpusRow,
} from './utils'

type UseCorpusViewStateArgs = {
  imports: TradingViewImportedStrategy[]
  ignoredAttempts: TradingViewIgnoredAttempt[]
  corpusView: CorpusView
  healthFilter: HealthFilter
  focusFilter: DebugFocusFilter
  deferredQuery: string
  scrollTop: number
  viewportHeight: number
}

export function useCorpusViewState({
  imports,
  ignoredAttempts,
  corpusView,
  healthFilter,
  focusFilter,
  deferredQuery,
  scrollTop,
  viewportHeight,
}: UseCorpusViewStateArgs) {
  const sortedImports = useMemo(() => [...imports].sort(compareImports), [imports])
  const sortedIgnoredAttempts = useMemo(
    () => [...ignoredAttempts].sort(compareIgnoredAttempts),
    [ignoredAttempts],
  )

  const visibleRows = useMemo<VisibleCorpusRow[]>(() => {
    const importMatchesQuery = (item: TradingViewImportedStrategy) => {
      if (!getHealthFilterMatch(item, healthFilter)) return false
      if (!getDebugFocusMatch(item, focusFilter)) return false
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.strategy_name,
        item.author_username ?? '',
        item.description ?? '',
        item.engine_last_message ?? '',
        item.engine_last_error ?? '',
        item.engine_last_stage ?? '',
        item.tv_parity_summary ?? '',
        item.tv_parity_message ?? '',
        item.performance_summary ?? '',
        item.performance_message ?? '',
        item.cpu_gpu_parity_summary ?? '',
        item.cpu_gpu_parity_message ?? '',
        item.cpu_gpu_exact_parity_summary ?? '',
        item.cpu_gpu_exact_parity_message ?? '',
        item.cpu_gpu_fast_parity_summary ?? '',
        item.cpu_gpu_fast_parity_message ?? '',
        item.strategy_kind,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    }

    const ignoredMatchesQuery = (item: TradingViewIgnoredAttempt) => {
      if (!deferredQuery) return true
      const haystack = [
        item.remote_name,
        item.author_username ?? '',
        item.reason,
        item.script_type ?? '',
        item.last_feed_script_type ?? '',
        item.last_sort ?? '',
        item.detail_url,
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    }

    if (corpusView === 'imported') {
      return sortedImports
        .filter(importMatchesQuery)
        .map((item) => ({
          kind: 'imported' as const,
          key: `import:${item.strategy_id}`,
          sortTime:
            item.engine_last_failure_at ??
            item.metadata_updated_at ??
            item.source_updated_at ??
            item.source_created_at ??
            0,
          item,
        }))
    }

    if (corpusView === 'ignored') {
      return sortedIgnoredAttempts
        .filter(ignoredMatchesQuery)
        .map((item) => ({
          kind: 'ignored' as const,
          key: `ignored:${item.external_id}`,
          sortTime: item.last_seen_at,
          item,
        }))
    }

    const importRows = sortedImports
      .filter((item) => {
        if (!deferredQuery) return true
        const haystack = [
          item.remote_name,
          item.strategy_name,
          item.author_username ?? '',
          item.description ?? '',
          item.engine_last_message ?? '',
          item.engine_last_error ?? '',
          item.engine_last_stage ?? '',
          item.tv_parity_summary ?? '',
          item.tv_parity_message ?? '',
          item.performance_summary ?? '',
          item.performance_message ?? '',
          item.cpu_gpu_parity_summary ?? '',
          item.cpu_gpu_parity_message ?? '',
          item.cpu_gpu_exact_parity_summary ?? '',
          item.cpu_gpu_exact_parity_message ?? '',
          item.cpu_gpu_fast_parity_summary ?? '',
          item.cpu_gpu_fast_parity_message ?? '',
          item.strategy_kind,
        ]
          .join(' ')
          .toLowerCase()
        return haystack.includes(deferredQuery)
      })
      .map((item) => ({
        kind: 'imported' as const,
        key: `import:${item.strategy_id}`,
        sortTime:
          item.engine_last_failure_at ??
          item.metadata_updated_at ??
          item.source_updated_at ??
          item.source_created_at ??
          0,
        item,
      }))

    const ignoredRows = sortedIgnoredAttempts
      .filter(ignoredMatchesQuery)
      .map((item) => ({
        kind: 'ignored' as const,
        key: `ignored:${item.external_id}`,
        sortTime: item.last_seen_at,
        item,
      }))

    return [...importRows, ...ignoredRows].sort((left, right) => right.sortTime - left.sortTime)
  }, [corpusView, deferredQuery, focusFilter, healthFilter, sortedIgnoredAttempts, sortedImports])

  const importsStats = useMemo(() => {
    const total = imports.length
    const incorrect = imports.filter((item) => item.engine_debug_required).length
    const correct = imports.filter((item) => isHealthy(item)).length
    const pending = imports.filter((item) => isPending(item)).length
    const tvGap = imports.filter((item) => normalizeDebugCheckStatus(item.tv_parity_status) !== 'pass').length
    const perfGap = imports.filter((item) => normalizeDebugCheckStatus(item.performance_status) !== 'pass').length
    const cpuGpuGap = imports.filter((item) => {
      const exact = normalizeDebugCheckStatus(getCpuGpuExactParityStatus(item))
      const fast = normalizeDebugCheckStatus(getCpuGpuFastParityStatus(item))
      return exact !== 'pass' || (fast !== 'pass' && fast !== 'not_run')
    }).length
    const ready = imports.filter((item) => {
      const tvStatus = normalizeDebugCheckStatus(item.tv_parity_status)
      const perfStatus = normalizeDebugCheckStatus(item.performance_status)
      const cpuGpuExactStatus = normalizeDebugCheckStatus(getCpuGpuExactParityStatus(item))
      const cpuGpuFastStatus = normalizeDebugCheckStatus(getCpuGpuFastParityStatus(item))
      return (
        !item.engine_debug_required &&
        tvStatus === 'pass' &&
        (perfStatus === 'pass' || perfStatus === 'not_run') &&
        (cpuGpuExactStatus === 'pass' || cpuGpuExactStatus === 'not_run') &&
        (cpuGpuFastStatus === 'pass' || cpuGpuFastStatus === 'not_run')
      )
    }).length
    const progress = total > 0 ? Math.round((correct / total) * 100) : 0
    return {
      total,
      incorrect,
      correct,
      pending,
      progress,
      ignored: ignoredAttempts.length,
      tvGap,
      perfGap,
      cpuGpuGap,
      ready,
    }
  }, [ignoredAttempts.length, imports])

  const nextIssue = useMemo(
    () => sortedImports.find((item) => item.engine_debug_required || isPending(item)) ?? null,
    [sortedImports],
  )

  const startIndex = useMemo(
    () => Math.max(0, Math.floor(scrollTop / IMPORT_ROW_HEIGHT) - VIRTUAL_OVERSCAN),
    [scrollTop],
  )

  const endIndex = useMemo(() => {
    const visibleCount = Math.ceil(viewportHeight / IMPORT_ROW_HEIGHT) + VIRTUAL_OVERSCAN * 2
    return Math.min(visibleRows.length, startIndex + visibleCount)
  }, [startIndex, viewportHeight, visibleRows.length])

  const virtualItems = useMemo(
    () =>
      visibleRows.slice(startIndex, endIndex).map((row, offset) => ({
        row,
        top: (startIndex + offset) * IMPORT_ROW_HEIGHT,
      })),
    [endIndex, startIndex, visibleRows],
  )

  return {
    sortedImports,
    visibleRows,
    importsStats,
    nextIssue,
    virtualItems,
  }
}
