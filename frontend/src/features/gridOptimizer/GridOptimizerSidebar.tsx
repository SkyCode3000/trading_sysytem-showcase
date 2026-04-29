import { createPortal } from 'react-dom'
import { CalendarClock, History, Sparkles } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import type { GridOptimizerSidebarTab } from './gridOptimizerShellTypes'

interface GridOptimizerSidebarProps {
  historyPortal?: HTMLElement | null
  activeTab: GridOptimizerSidebarTab
  onChangeTab: (tab: GridOptimizerSidebarTab) => void
  controlSlot?: React.ReactNode
  children: React.ReactNode
}

export default function GridOptimizerSidebar({
  historyPortal,
  activeTab,
  onChangeTab,
  controlSlot,
  children,
}: GridOptimizerSidebarProps) {
  const isControlActive = activeTab === 'autopilot' || activeTab === 'health'

  const body = (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="grid grid-cols-3 gap-2">
        <Button
          type="button"
          variant={activeTab === 'runs' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('runs')}
          className={cn(
            'rounded-full',
            activeTab === 'runs' &&
              'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
          )}
        >
          <History size={14} />
          Scans
        </Button>
        <Button
          type="button"
          variant={isControlActive ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('autopilot')}
          className={cn(
            'rounded-full',
            isControlActive &&
              'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
          )}
        >
          <Sparkles size={14} />
          Control
        </Button>
        <Button
          type="button"
          variant={activeTab === 'schedules' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('schedules')}
          className={cn(
            'rounded-full',
            activeTab === 'schedules' &&
              'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
          )}
        >
          <CalendarClock size={14} />
          Plans
        </Button>
      </div>
      {controlSlot}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  )

  return historyPortal ? createPortal(body, historyPortal) : body
}
