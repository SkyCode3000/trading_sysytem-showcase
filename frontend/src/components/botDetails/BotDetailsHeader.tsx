import { Activity, ListOrdered, Receipt, RefreshCw, ScrollText } from 'lucide-react'
import type { ReactNode } from 'react'
import type { BotResponse } from '../../lib/api'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'
import { TabButton } from './BotDetailsUi'
import {
  formatStatusLabel,
  formatTime,
  statusBadgeClass,
  statusDotClass,
} from './botDetailsFormatters'
import type { BotDetailsTab } from './botDetailsTypes'

type BotDetailsHeaderProps = {
  bot: BotResponse
  scriptName: string
  activeTab: BotDetailsTab
  canManagePosition: boolean
  canStart: boolean
  canStop: boolean
  isClosingPosition: boolean
  onTabChange: (tab: BotDetailsTab) => void
  onRefresh: () => void
  onStart: () => void
  onStop: () => void
  onClosePosition: () => void
}

const tabs: Array<{ id: BotDetailsTab; label: string; icon: ReactNode }> = [
  { id: 'overview', label: 'Overview', icon: <Activity size={12} /> },
  { id: 'orders', label: 'Orders', icon: <ListOrdered size={12} /> },
  { id: 'fills', label: 'Fills', icon: <Receipt size={12} /> },
  { id: 'logs', label: 'Logs', icon: <ScrollText size={12} /> },
]

export default function BotDetailsHeader({
  bot,
  scriptName,
  activeTab,
  canManagePosition,
  canStart,
  canStop,
  isClosingPosition,
  onTabChange,
  onRefresh,
  onStart,
  onStop,
  onClosePosition,
}: BotDetailsHeaderProps) {
  const stats = bot.stats

  return (
    <div className="border-b border-border/70 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold text-foreground">
              {bot.symbol} {bot.timeframe}
            </h3>
            <span
              className={cn(
                'rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]',
                statusBadgeClass(bot.status),
              )}
            >
              {formatStatusLabel(bot.status)}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>{scriptName}</span>
            <span className="inline-flex items-center gap-2">
              <span className={cn('h-2 w-2 rounded-full', statusDotClass(bot.status))} />
              Updated {formatTime(stats?.last_update ?? bot.updated_at)}
            </span>
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onRefresh}>
            <RefreshCw size={13} />
            Refresh
          </Button>
          <Button
            onClick={onStart}
            disabled={!canStart}
            variant="outline"
            size="sm"
            className="border-[hsl(var(--tv-green)/0.32)] text-[hsl(var(--tv-green))]"
          >
            Start
          </Button>
          <Button
            onClick={onStop}
            disabled={!canStop}
            variant="outline"
            size="sm"
            className="border-[hsl(var(--tv-red)/0.32)] text-[hsl(var(--tv-red))]"
          >
            Stop
          </Button>
          <Button
            onClick={onClosePosition}
            disabled={!canManagePosition || isClosingPosition}
            variant="outline"
            size="sm"
            className="border-[hsl(var(--tv-amber)/0.32)] text-[hsl(var(--tv-amber))]"
          >
            {isClosingPosition ? 'Closing...' : 'Close position'}
          </Button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <TabButton
            key={tab.id}
            active={activeTab === tab.id}
            icon={tab.icon}
            label={tab.label}
            onClick={() => onTabChange(tab.id)}
          />
        ))}
      </div>
    </div>
  )
}
