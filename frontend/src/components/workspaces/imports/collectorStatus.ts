import type {
  TradingViewCollectorServiceSnapshot,
  TradingViewCollectorSnapshot,
  TradingViewRunSnapshot,
} from '../../../lib/api'
import type { CollectorServiceStatus } from './types'

export const deriveCollectorServiceStatus = (
  snapshot: TradingViewCollectorServiceSnapshot,
): CollectorServiceStatus => {
  if (snapshot.reachable) return 'connected'
  if (snapshot.state === 'starting') return 'unknown'
  return 'disconnected'
}

export const isActiveCompileStatus = (value?: string | null) =>
  value === 'queued' || value === 'running'

export const isCollectorActive = (snapshot: TradingViewCollectorSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'

export const isTradingViewRunActive = (snapshot: TradingViewRunSnapshot | null) =>
  snapshot?.status === 'running' || snapshot?.status === 'stopping'
