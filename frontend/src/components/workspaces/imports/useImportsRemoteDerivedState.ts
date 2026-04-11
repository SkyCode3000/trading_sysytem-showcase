import { useMemo } from 'react'
import type {
  TradingViewCollectorServiceSnapshot,
  TradingViewCollectorSnapshot,
  TradingViewRunSnapshot,
} from '../../../lib/api'
import {
  collectorBadge,
  collectorServiceBadge,
  tradingViewRunBadge,
  type CollectorServiceStatus,
} from './utils'
import {
  buildCollectorServiceControlSummary,
  buildCollectorServiceSummary,
  buildDebugCaptureSummary,
  buildDebugGoldenSummary,
  buildDebugRunSummary,
  buildRunArtifactView,
} from './remoteStateHelpers'

type UseImportsRemoteDerivedStateArgs = {
  collectorServiceCheckedAt: number | null
  collectorServicePinging: boolean
  collectorServiceSnapshot: TradingViewCollectorServiceSnapshot | null
  collectorServiceStatus: CollectorServiceStatus
  collectorSnapshot: TradingViewCollectorSnapshot | null
  runSnapshot: TradingViewRunSnapshot | null
}

export function useImportsRemoteDerivedState({
  collectorServiceCheckedAt,
  collectorServicePinging,
  collectorServiceSnapshot,
  collectorServiceStatus,
  collectorSnapshot,
  runSnapshot,
}: UseImportsRemoteDerivedStateArgs) {
  const tradingViewGoldenScreenshot = useMemo(
    () => buildRunArtifactView(runSnapshot, ['screenshot', 'golden_screenshot']),
    [runSnapshot],
  )
  const tradingViewLocalScreenshot = useMemo(
    () => buildRunArtifactView(runSnapshot, ['local_screenshot']),
    [runSnapshot],
  )

  return {
    collectorBadgeState: collectorBadge(collectorSnapshot),
    collectorCurrentAction:
      collectorSnapshot?.current_item_name || collectorSnapshot?.last_error || 'Collection is idle.',
    collectorLogs: collectorSnapshot?.recent_logs ?? [],
    collectorServiceBadgeState: collectorServiceBadge(
      collectorServiceStatus,
      collectorServicePinging,
    ),
    collectorServiceControlSummary:
      buildCollectorServiceControlSummary(collectorServiceSnapshot),
    collectorServiceSummary: buildCollectorServiceSummary({
      pinging: collectorServicePinging,
      status: collectorServiceStatus,
      checkedAt: collectorServiceCheckedAt,
    }),
    debugCaptureSummary: buildDebugCaptureSummary(runSnapshot),
    debugGoldenSummary: buildDebugGoldenSummary(runSnapshot),
    debugRunSummary: buildDebugRunSummary(runSnapshot),
    tradingViewGoldenScreenshotName: tradingViewGoldenScreenshot.name,
    tradingViewGoldenScreenshotUrl: tradingViewGoldenScreenshot.url,
    tradingViewLocalScreenshotName: tradingViewLocalScreenshot.name,
    tradingViewLocalScreenshotUrl: tradingViewLocalScreenshot.url,
    tradingViewRunBadgeState: tradingViewRunBadge(runSnapshot),
    tradingViewRunCurrentAction:
      runSnapshot?.strategy_name || runSnapshot?.last_error || 'Original TradingView run is idle.',
    tradingViewRunLogs: runSnapshot?.recent_logs ?? [],
  }
}
