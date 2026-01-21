interface WorkspaceTabsProps {
  activeTab: 'editor' | 'optimizer' | 'bots'
  onChange: (tab: 'editor' | 'optimizer' | 'bots') => void
}

const tabs = [
  { id: 'editor', label: 'Editor' },
  { id: 'optimizer', label: 'Optimizer' },
  { id: 'bots', label: 'Bots' },
] as const

export default function WorkspaceTabs({ activeTab, onChange }: WorkspaceTabsProps) {
  return (
    <div className="border-b border-border bg-background px-4">
      <div className="flex gap-3" role="tablist" aria-label="Workspace">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={`px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                isActive
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
