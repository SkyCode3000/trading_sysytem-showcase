import { createPortal } from 'react-dom'
import { History, CalendarClock } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'

interface GridOptimizerSidebarProps {
  historyPortal?: HTMLElement | null
  activeTab: 'runs' | 'schedules'
  onChangeTab: (tab: 'runs' | 'schedules') => void
  actions?: React.ReactNode
  children: React.ReactNode
}

export default function GridOptimizerSidebar({
  historyPortal,
  activeTab,
  onChangeTab,
  actions,
  children,
}: GridOptimizerSidebarProps) {
  const body = (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {actions ? <div className="shrink-0">{actions}</div> : null}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant={activeTab === 'runs' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('runs')}
          className={cn('rounded-full', activeTab === 'runs' && 'border-primary/22 bg-primary/10 text-primary')}
        >
          <History size={14} />
          Runs
        </Button>
        <Button
          type="button"
          variant={activeTab === 'schedules' ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => onChangeTab('schedules')}
          className={cn('rounded-full', activeTab === 'schedules' && 'border-primary/22 bg-primary/10 text-primary')}
        >
          <CalendarClock size={14} />
          Scheduler
        </Button>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )

  return historyPortal ? createPortal(body, historyPortal) : body
}
