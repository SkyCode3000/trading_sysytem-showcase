import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type RealtimeSnapshot } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { mergePrependedHistory } from '../lib/historyPaging'
import { buildRealtimeHistoryRequest } from '../lib/realtimeRequests'
import { timeframeToMs } from '../lib/timeframe'
import { useAppStore, type OhlcvBar } from '../store/appStore'
import type { HistoryLoadResult, HistoryRequest } from './chartCanvas/types'

export type ChartHistoryStatus = 'idle' | 'loading' | 'done' | 'error'

type UseChartHistoryPagingArgs = {
  symbol: string
  timeframe: string
  realtimeSessionId: string | null
  setBars: (bars: OhlcvBar[]) => void
  applyRealtimeSnapshot: (snapshot: RealtimeSnapshot) => void
}

export function useChartHistoryPaging({
  symbol,
  timeframe,
  realtimeSessionId,
  setBars,
  applyRealtimeSnapshot,
}: UseChartHistoryPagingArgs) {
  const [historyStatus, setHistoryStatus] = useState<ChartHistoryStatus>('idle')
  const [historyStatusText, setHistoryStatusText] = useState('')
  const historyContextVersionRef = useRef(0)
  const historyStatusTimerRef = useRef<number | null>(null)
  const historyRecomputeTimerRef = useRef<number | null>(null)

  const showHistoryStatus = useCallback((status: ChartHistoryStatus, text: string, autoHideMs?: number) => {
    setHistoryStatus(status)
    setHistoryStatusText(text)
    if (historyStatusTimerRef.current !== null) {
      window.clearTimeout(historyStatusTimerRef.current)
      historyStatusTimerRef.current = null
    }
    if (status !== 'idle' && autoHideMs && autoHideMs > 0) {
      historyStatusTimerRef.current = window.setTimeout(() => {
        historyStatusTimerRef.current = null
        setHistoryStatus('idle')
        setHistoryStatusText('')
      }, autoHideMs)
    }
  }, [])

  useEffect(() => {
    historyContextVersionRef.current += 1
    showHistoryStatus('idle', '')
    if (historyRecomputeTimerRef.current !== null) {
      window.clearTimeout(historyRecomputeTimerRef.current)
      historyRecomputeTimerRef.current = null
    }
  }, [symbol, timeframe, showHistoryStatus])

  useEffect(() => {
    return () => {
      if (historyStatusTimerRef.current !== null) {
        window.clearTimeout(historyStatusTimerRef.current)
      }
      if (historyRecomputeTimerRef.current !== null) {
        window.clearTimeout(historyRecomputeTimerRef.current)
      }
    }
  }, [])

  const scheduleHistoryRecompute = useCallback(
    (contextVersion: number, expectedSymbol: string, expectedTimeframe: string) => {
      if (realtimeSessionId) return
      if (historyRecomputeTimerRef.current !== null) {
        window.clearTimeout(historyRecomputeTimerRef.current)
      }
      historyRecomputeTimerRef.current = window.setTimeout(() => {
        historyRecomputeTimerRef.current = null
        const latestState = useAppStore.getState()
        if (
          historyContextVersionRef.current !== contextVersion ||
          latestState.symbol !== expectedSymbol ||
          latestState.timeframe !== expectedTimeframe
        ) {
          return
        }
        showHistoryStatus('loading', 'Recalculating loaded history...')
        void runBacktest({
          symbol: expectedSymbol,
          timeframe: expectedTimeframe,
          historyScope: 'loaded',
          silent: true,
          background: true,
        })
          .then((didRun) => {
            if (!didRun) {
              showHistoryStatus('idle', '')
              return
            }
            const afterState = useAppStore.getState()
            if (
              historyContextVersionRef.current !== contextVersion ||
              afterState.symbol !== expectedSymbol ||
              afterState.timeframe !== expectedTimeframe
            ) {
              return
            }
            showHistoryStatus('done', 'History recalculated', 1600)
          })
          .catch(() => {
            const afterState = useAppStore.getState()
            if (
              historyContextVersionRef.current !== contextVersion ||
              afterState.symbol !== expectedSymbol ||
              afterState.timeframe !== expectedTimeframe
            ) {
              return
            }
            showHistoryStatus('error', 'History recalculation failed. Retry Compile.', 2600)
          })
      }, 650)
    },
    [realtimeSessionId, showHistoryStatus],
  )

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest): Promise<HistoryLoadResult> => {
      const contextVersion = historyContextVersionRef.current
      const expectedSymbol = symbol
      const expectedTimeframe = timeframe
      const expectedSessionId = realtimeSessionId
      const endTime = earliestTime - 1
      const timeframeMs = timeframeToMs(expectedTimeframe)
      const requestHistoryBatch = async () => {
        const primaryRes = await api.getData(expectedSymbol, expectedTimeframe, undefined, endTime, 1000)
        const currentBars = useAppStore.getState().bars
        const primaryMerge = mergePrependedHistory(currentBars, primaryRes.bars || [], {
          timeframe: expectedTimeframe,
        })
        if (primaryMerge.status !== 'invalid' || !timeframeMs || expectedTimeframe.endsWith('M')) {
          return primaryMerge
        }

        const startTime = endTime - timeframeMs * 1000
        const fallbackRes = await api.getData(expectedSymbol, expectedTimeframe, startTime, endTime, 1000)
        return mergePrependedHistory(useAppStore.getState().bars, fallbackRes.bars || [], {
          timeframe: expectedTimeframe,
        })
      }
      try {
        showHistoryStatus('loading', 'Loading deeper history...')
        if (realtimeSessionId) {
          const mergeResult = await requestHistoryBatch()
          const latestState = useAppStore.getState()
          if (
            historyContextVersionRef.current !== contextVersion ||
            latestState.symbol !== expectedSymbol ||
            latestState.timeframe !== expectedTimeframe ||
            latestState.realtimeSessionId !== expectedSessionId
          ) {
            return { kind: 'rejected' }
          }
          if (mergeResult.status === 'invalid') {
            showHistoryStatus('error', 'History boundary mismatch. No contiguous older bars found.', 2600)
            return { kind: 'rejected' }
          }
          if (mergeResult.status === 'empty') {
            showHistoryStatus('done', 'No more history available', 1600)
            return { kind: 'exhausted' }
          }

          const historyRes = await api.realtimeHistory(
            buildRealtimeHistoryRequest(realtimeSessionId, mergeResult.merged),
          )
          const afterHistoryState = useAppStore.getState()
          if (
            historyContextVersionRef.current !== contextVersion ||
            afterHistoryState.symbol !== expectedSymbol ||
            afterHistoryState.timeframe !== expectedTimeframe ||
            afterHistoryState.realtimeSessionId !== expectedSessionId
          ) {
            return { kind: 'rejected' }
          }

          setBars(mergeResult.merged)
          applyRealtimeSnapshot(historyRes.snapshot)
          const latest = useAppStore.getState().result
          if (latest) {
            useAppStore.getState().setResult({
              ...latest,
              sourceBarIndexOffset: 0,
              barsContextLength: mergeResult.merged.length,
              performance: {
                compile: historyRes.performance?.compile ?? latest.performance?.compile,
                runtime: historyRes.performance?.runtime ?? latest.performance?.runtime,
              },
            })
          }
          showHistoryStatus('done', `Loaded ${mergeResult.added} bars`, 1800)
          return { kind: 'loaded', added: mergeResult.added }
        }

        const mergeResult = await requestHistoryBatch()
        const latestState = useAppStore.getState()
        if (
          historyContextVersionRef.current !== contextVersion ||
          latestState.symbol !== expectedSymbol ||
          latestState.timeframe !== expectedTimeframe
        ) {
          return { kind: 'rejected' }
        }
        if (mergeResult.status === 'invalid') {
          showHistoryStatus('error', 'History boundary mismatch. No contiguous older bars found.', 2600)
          return { kind: 'rejected' }
        }
        if (mergeResult.status === 'loaded') {
          setBars(mergeResult.merged)
          showHistoryStatus('done', `Loaded ${mergeResult.added} bars`, 1200)
          scheduleHistoryRecompute(contextVersion, expectedSymbol, expectedTimeframe)
          return { kind: 'loaded', added: mergeResult.added }
        }
        showHistoryStatus('done', 'No more history available', 1600)
        return { kind: 'exhausted' }
      } catch {
        showHistoryStatus('error', 'History load failed. Retry scrolling.', 2600)
        return { kind: 'rejected' }
      }
    },
    [
      symbol,
      timeframe,
      setBars,
      realtimeSessionId,
      applyRealtimeSnapshot,
      showHistoryStatus,
      scheduleHistoryRecompute,
    ],
  )

  return {
    historyStatus,
    historyStatusText,
    handleRequestMoreHistory,
  }
}
