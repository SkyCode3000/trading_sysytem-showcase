import {
  API_BASE_URL,
  type TradingViewCollectorConfig,
  type TradingViewCollectorServiceSnapshot,
  type TradingViewRunSnapshot,
} from '../../../lib/api'
import { formatDateTime, formatShortStatus } from './formatters'
import type {
  CollectorRunMode,
  CollectorScope,
  CollectorServiceStatus,
  CollectorSortMode,
} from './types'

export const getErrorStatus = (error: unknown): number | null => {
  if (!error || typeof error !== 'object') return null
  const maybeStatus = (error as { status?: unknown }).status
  if (typeof maybeStatus === 'number') return maybeStatus
  const maybeResponseStatus = (error as { response?: { status?: unknown } }).response?.status
  return typeof maybeResponseStatus === 'number' ? maybeResponseStatus : null
}

export const normalizeImportsCursorMs = (cursorMs?: number) =>
  typeof cursorMs === 'number' && Number.isFinite(cursorMs) ? cursorMs : null

type CollectorStartConfigArgs = {
  collectorScope: CollectorScope
  collectorSortMode: CollectorSortMode
  collectorRunMode: CollectorRunMode
  pagesPerFeed: string
}

export const buildCollectorStartConfig = ({
  collectorScope,
  collectorSortMode,
  collectorRunMode,
  pagesPerFeed,
}: CollectorStartConfigArgs): Partial<TradingViewCollectorConfig> => {
  const pages = Math.max(1, Math.min(50, Number.parseInt(pagesPerFeed, 10) || 10))
  return {
    include_all_results:
      collectorScope === 'everything' || collectorScope === 'all-results',
    include_strategies:
      collectorScope === 'everything' || collectorScope === 'strategies',
    include_indicators:
      collectorScope === 'everything' || collectorScope === 'indicators',
    include_libraries:
      collectorScope === 'everything' || collectorScope === 'libraries',
    include_recent_sort: collectorSortMode !== 'default',
    include_default_sort: collectorSortMode !== 'recent',
    queue_compile_after_import: false,
    pages_per_feed: pages,
    continuous: collectorRunMode === 'continuous',
  }
}

type CollectorServiceSummaryArgs = {
  pinging: boolean
  status: CollectorServiceStatus
  checkedAt: number | null
}

export const buildCollectorServiceSummary = ({
  pinging,
  status,
  checkedAt,
}: CollectorServiceSummaryArgs) => {
  if (pinging) return 'Checking collector daemon...'
  if (status === 'connected') return `daemon online | last ping ${formatDateTime(checkedAt)}`
  if (status === 'disconnected') return `daemon offline | last ping ${formatDateTime(checkedAt)}`
  return 'daemon status unknown'
}

export const buildCollectorServiceControlSummary = (
  snapshot: TradingViewCollectorServiceSnapshot | null,
) => {
  if (!snapshot) return 'n/a'
  if (snapshot.launched_by_app) return `launched from main app | pid ${snapshot.pid ?? 'n/a'}`
  return snapshot.reachable ? 'running outside main app' : 'not running'
}

const buildArtifactUrl = (downloadUrl: string, updatedAt?: number | null) => {
  const url = new URL(downloadUrl, API_BASE_URL)
  if (updatedAt) {
    url.searchParams.set('t', String(updatedAt))
  }
  return url.toString()
}

export const buildRunArtifactView = (
  snapshot: TradingViewRunSnapshot | null,
  kinds: readonly string[],
) => {
  const artifact = snapshot?.artifacts.find((item) => kinds.includes(item.kind))
  if (!artifact) return { url: null, name: null }
  return {
    url: buildArtifactUrl(artifact.download_url, snapshot?.updated_at),
    name: artifact.file_name,
  }
}

export const buildDebugRunSummary = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot?.strategy_name
    ? `${snapshot.strategy_name} | ${formatShortStatus(snapshot.status)}`
    : 'No active compare run'

export const buildDebugCaptureSummary = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot
    ? `Golden ${snapshot.golden_screenshot_path ? 'ready' : 'pending'} | Local ${snapshot.local_screenshot_path ? 'ready' : 'pending'}`
    : 'No screenshot yet'

export const buildDebugGoldenSummary = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot
    ? `TV report ${snapshot.report_path ? 'ready' : 'pending'} | Local report ${snapshot.local_report_path ? 'ready' : 'pending'}`
    : 'No golden comparison yet'
