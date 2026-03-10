import { Bot, Code2, Gauge } from 'lucide-react'

interface WorkspaceTabsProps {
  activeTab: 'editor' | 'optimizer' | 'bots'
  onChange: (tab: 'editor' | 'optimizer' | 'bots') => void
}

const tabs = [
  {
    id: 'editor',
    step: '01',
    label: 'Strategy Studio',
    description: 'Create, debug and refine Pine logic with live chart context.',
    icon: Code2,
  },
  {
    id: 'optimizer',
    step: '02',
    label: 'Optimization Lab',
    description: 'Sweep parameters, compare runs and surface best configurations.',
    icon: Gauge,
  },
  {
    id: 'bots',
    step: '03',
    label: 'Bot Deployment',
    description: 'Launch, monitor and control execution from the same terminal.',
    icon: Bot,
  },
] as const

export default function WorkspaceTabs({ activeTab, onChange }: WorkspaceTabsProps) {
  return (
    <div className="border-b border-white/5 px-4 pb-4">
      <div className="grid gap-3 lg:grid-cols-3" role="tablist" aria-label="Workspace">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          const Icon = tab.icon
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={`shell-panel-soft group rounded-[24px] border px-5 py-4 text-left transition-all ${
                isActive
                  ? 'border-primary/45 bg-[linear-gradient(180deg,hsl(var(--surface-strong)/0.98),hsl(var(--surface))/0.98)] text-foreground shadow-[0_20px_50px_hsl(var(--shadow)/0.35)]'
                  : 'text-muted-foreground hover:border-primary/25 hover:text-foreground'
              }`}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <span className="section-kicker">{tab.step}</span>
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-2xl border ${
                    isActive
                      ? 'border-primary/30 bg-primary/12 text-primary'
                      : 'border-border/80 bg-[hsl(var(--surface-soft)/0.7)] text-muted-foreground group-hover:text-foreground'
                  }`}
                >
                  <Icon size={18} />
                </span>
              </div>
              <div className="text-lg font-semibold">{tab.label}</div>
              <div className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {tab.description}
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
