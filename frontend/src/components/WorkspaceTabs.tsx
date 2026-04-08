import { Bot, Code2, Gauge, Globe2 } from 'lucide-react'

interface WorkspaceTabsProps {
  activeTab: 'editor' | 'optimizer' | 'library' | 'bots'
  onChange: (tab: 'editor' | 'optimizer' | 'library' | 'bots') => void
}

const tabs = [
  {
    id: 'library',
    label: 'TV Library',
    icon: Globe2,
  },
  {
    id: 'editor',
    label: 'Strategy Studio',
    icon: Code2,
  },
  {
    id: 'optimizer',
    label: 'Optimization Lab',
    icon: Gauge,
  },

  {
    id: 'bots',
    label: 'Bot Deployment',
    icon: Bot,
  },
] as const

export default function WorkspaceTabs({ activeTab, onChange }: WorkspaceTabsProps) {
  return (
    <div className="border-b border-white/5 px-4 pb-4">
      <div className="grid gap-3 lg:grid-cols-4" role="tablist" aria-label="Workspace">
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
              className={`shell-panel-soft group rounded-[18px] border px-5 py-4 text-left transition-all ${
                isActive
                  ? 'border-[hsl(var(--primary)/0.22)] bg-[linear-gradient(180deg,hsl(var(--surface-strong)/0.98),hsl(var(--surface))/0.98)] text-foreground shadow-[0_14px_32px_hsl(var(--shadow)/0.18)]'
                  : 'text-muted-foreground hover:border-primary/25 hover:text-foreground'
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-[14px] border ${
                    isActive
                      ? 'border-[hsl(var(--primary)/0.2)] bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
                      : 'border-border/80 bg-[hsl(var(--surface-soft)/0.7)] text-muted-foreground group-hover:text-foreground'
                  }`}
                >
                  <Icon size={18} />
                </span>
                <div className="text-lg font-semibold">{tab.label}</div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
