import { AlertTriangle, CheckCircle2, Library, Wrench } from 'lucide-react'
import type {
  TradingViewCollectorSnapshot,
  TradingViewImportedScript,
  TradingViewRunSnapshot,
} from '../../../lib/api'
import { isHealthy, isMissingLibrarySource } from './debugMatrix'
import type { CollectorServiceStatus } from './types'

export const statusBadge = (item: TradingViewImportedScript) => {
  if (isMissingLibrarySource(item)) {
    return {
      label: 'Missing library',
      className:
        'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.1)] text-[hsl(var(--primary))]',
      icon: Library,
    }
  }
  if (item.engine_debug_required) {
    return {
      label: 'Incorrect',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      icon: Wrench,
    }
  }
  if (isHealthy(item)) {
    return {
      label: 'Correct',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      icon: CheckCircle2,
    }
  }
  return {
    label: 'Pending',
    className:
      'border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
    icon: AlertTriangle,
  }
}

export const collectorBadge = (snapshot: TradingViewCollectorSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Paused',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}

export const collectorServiceBadge = (status: CollectorServiceStatus, pinging: boolean) => {
  if (pinging) {
    return {
      label: 'Checking daemon',
      className:
        'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
    }
  }
  if (status === 'connected') {
    return {
      label: 'Daemon online',
      className:
        'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    }
  }
  if (status === 'disconnected') {
    return {
      label: 'Daemon offline',
      className:
        'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
    }
  }
  return {
    label: 'Daemon unknown',
    className: 'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
  }
}

export const tradingViewRunBadge = (snapshot: TradingViewRunSnapshot | null) => {
  switch (snapshot?.status) {
    case 'running':
      return {
        label: 'Running',
        className:
          'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]',
      }
    case 'stopping':
      return {
        label: 'Stopping',
        className:
          'border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
      }
    case 'failed':
      return {
        label: 'Failed',
        className:
          'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-destructive',
      }
    case 'completed':
      return {
        label: 'Completed',
        className:
          'border-[hsl(var(--tv-green)/0.26)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
      }
    case 'stopped':
      return {
        label: 'Stopped',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
    default:
      return {
        label: 'Idle',
        className:
          'border-border/70 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
      }
  }
}
