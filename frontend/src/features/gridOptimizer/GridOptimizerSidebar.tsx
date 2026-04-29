import { createPortal } from 'react-dom'
import { CalendarClock, HeartPulse, History, Sparkles } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import type { GridOptimizerSidebarTab } from './gridOptimizerShellTypes'

interface GridOptimizerSidebarProps {
  historyPortal?: HTMLElement | null
  activeTab: GridOptimizerSidebarTab
  onChangeTab: (tab: GridOptimizerSidebarTab) => void
  children: React.ReactNode
}

export default function GridOptimizerSidebar({
  historyPortal,
  activeTab,
  onChangeTab,
  children,
}: GridOptimizerSidebarProps) {
  const body = (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      <div className="grid grid-cols-2 gap-2">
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
          Runs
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
          Scheduler
        </Button>
        <Button
          type="button"
          variant={activeTab === 'autopilot' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('autopilot')}
          className={cn(
            'rounded-full',
            activeTab === 'autopilot' &&
              'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
          )}
        >
          <Sparkles size={14} />
          Autopilot
        </Button>
        <Button
          type="button"
          variant={activeTab === 'health' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('health')}
          className={cn(
            'rounded-full',
            activeTab === 'health' &&
              'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]',
          )}
        >
          <HeartPulse size={14} />
          Health
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  )

  return historyPortal ? createPortal(body, historyPortal) : body
}
