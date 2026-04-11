import { useMemo } from 'react'
import type { TradingViewIgnoredAttempt, TradingViewImportedStrategy } from '../../../lib/api'
import {
  IMPORT_ROW_HEIGHT,
  VIRTUAL_OVERSCAN,
  compareIgnoredAttempts,
  compareImports,
  getDebugFocusMatch,
  getHealthFilterMatch,
  getImportedDebugMatrix,
  isHealthy,
  isPending,
  isReadyForOneToOne,
  isActualDebugGap,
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

type PreparedImportRow = {
  item: TradingViewImportedStrategy
  haystack: string
  row: VisibleCorpusRow
}

type PreparedIgnoredRow = {
  item: TradingViewIgnoredAttempt
  haystack: string
  row: VisibleCorpusRow
}

const buildImportHaystack = (item: TradingViewImportedStrategy) =>
  [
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

const buildIgnoredHaystack = (item: TradingViewIgnoredAttempt) =>
  [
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

const importSortTime = (item: TradingViewImportedStrategy) =>
  item.engine_last_failure_at ??
  item.metadata_updated_at ??
  item.source_updated_at ??
  item.source_created_at ??
  0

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
  const {
    sortedImports,
    preparedImports,
    importsStats,
    nextIssue,
  } = useMemo(() => {
    const nextSortedImports = [...imports].sort(compareImports)
    const prepared = nextSortedImports.map<PreparedImportRow>((item) => ({
      item,
      haystack: buildImportHaystack(item),
      row: {
        kind: 'imported' as const,
        key: `import:${item.strategy_id}`,
        sortTime: importSortTime(item),
        item,
      },
    }))

    const counts = nextSortedImports.reduce(
      (acc, item) => {
        const matrix = getImportedDebugMatrix(item)
        acc.total += 1
        if (item.engine_debug_required) acc.incorrect += 1
        if (isHealthy(item)) acc.correct += 1
        if (isPending(item)) acc.pending += 1
        if (matrix.parser.tone !== 'pass') acc.parserGap += 1
        if (matrix.ir.tone !== 'pass') acc.irGap += 1
        if (matrix.exact.tone !== 'pass') acc.gpuExactGap += 1
        if (matrix.fast.tone !== 'pass') acc.gpuFastGap += 1
        if (isActualDebugGap(matrix.goldenCpuStatus)) acc.goldenGap += 1
        if (isActualDebugGap(matrix.cpuGpuExactStatus)) acc.cpuGpuExactGap += 1
        if (isActualDebugGap(matrix.cpuGpuFastStatus)) acc.cpuFastGap += 1
        if (isActualDebugGap(matrix.perfStatus)) acc.perfGap += 1
        if (isReadyForOneToOne(item)) acc.ready += 1
        return acc
      },
      {
        total: 0,
        incorrect: 0,
        correct: 0,
        pending: 0,
        parserGap: 0,
        irGap: 0,
        gpuExactGap: 0,
        gpuFastGap: 0,
        goldenGap: 0,
        cpuGpuExactGap: 0,
        cpuFastGap: 0,
        perfGap: 0,
        ready: 0,
      },
    )
    const progress = counts.total > 0 ? Math.round((counts.correct / counts.total) * 100) : 0
    return {
      sortedImports: nextSortedImports,
      preparedImports: prepared,
      importsStats: {
        ...counts,
        progress,
        ignored: ignoredAttempts.length,
      },
      nextIssue: nextSortedImports.find((item) => item.engine_debug_required || isPending(item)) ?? null,
    }
  }, [ignoredAttempts.length, imports])

  const preparedIgnoredAttempts = useMemo(
    () =>
      [...ignoredAttempts].sort(compareIgnoredAttempts).map<PreparedIgnoredRow>((item) => ({
        item,
        haystack: buildIgnoredHaystack(item),
        row: {
          kind: 'ignored' as const,
          key: `ignored:${item.external_id}`,
          sortTime: item.last_seen_at,
          item,
        },
      })),
    [ignoredAttempts],
  )

  const visibleRows = useMemo<VisibleCorpusRow[]>(() => {
    const importMatchesQuery = ({ item, haystack }: PreparedImportRow) => {
      if (!getHealthFilterMatch(item, healthFilter)) return false
      if (!getDebugFocusMatch(item, focusFilter)) return false
      if (!deferredQuery) return true
      return haystack.includes(deferredQuery)
    }

    const ignoredMatchesQuery = ({ haystack }: PreparedIgnoredRow) => {
      if (!deferredQuery) return true
      return haystack.includes(deferredQuery)
    }

    if (corpusView === 'imported') {
      return preparedImports
        .filter(importMatchesQuery)
        .map((prepared) => prepared.row)
    }

    if (corpusView === 'ignored') {
      return preparedIgnoredAttempts
        .filter(ignoredMatchesQuery)
        .map((prepared) => prepared.row)
    }

    const importRows = preparedImports
      .filter(importMatchesQuery)
      .map((prepared) => prepared.row)

    const ignoredRows = preparedIgnoredAttempts
      .filter(ignoredMatchesQuery)
      .map((prepared) => prepared.row)

    return [...importRows, ...ignoredRows].sort((left, right) => right.sortTime - left.sortTime)
  }, [corpusView, deferredQuery, focusFilter, healthFilter, preparedIgnoredAttempts, preparedImports])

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
