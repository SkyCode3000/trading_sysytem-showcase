import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'

export type GridOptimizerHealthState = 'enabled' | 'reduced' | 'watchlist' | 'disabled'

export const gridOptimizerHealthStateOrder: GridOptimizerHealthState[] = [
  'enabled',
  'reduced',
  'watchlist',
  'disabled',
]

export const normalizeGridOptimizerHealthState = (value?: string | null): GridOptimizerHealthState => {
  if (value === 'enabled' || value === 'reduced' || value === 'watchlist' || value === 'disabled') {
    return value
  }
  return 'watchlist'
}

export const gridOptimizerHealthStateMeta: Record<
  GridOptimizerHealthState,
  { label: string; badge: string; icon: LucideIcon }
> = {
  enabled: {
    label: 'Enabled',
    badge: 'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    icon: CheckCircle2,
  },
  reduced: {
    label: 'Reduced',
    badge: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    icon: Activity,
  },
  watchlist: {
    label: 'Watchlist',
    badge: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
    icon: ShieldAlert,
  },
  disabled: {
    label: 'Disabled',
    badge: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
    icon: AlertTriangle,
  },
}

export const formatGridOptimizerHealthPct = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : '--'

export const formatGridOptimizerHealthRatio = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '--'

export const formatGridOptimizerHealthList = (items: string[], emptyLabel: string) => {
  if (items.length === 0) return emptyLabel
  if (items.length <= 2) return items.join(', ')
  return `${items.slice(0, 2).join(', ')} +${items.length - 2}`
}

export const formatGridOptimizerHealthSortBy = (value: string) =>
  (value || 'net_profit')
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

export const formatGridOptimizerHealthRegimeLabel = (value?: string | null, emptyLabel = 'Unknown') =>
  value
    ? value
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : emptyLabel

export const formatGridOptimizerHealthDateTime = (value: number) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
