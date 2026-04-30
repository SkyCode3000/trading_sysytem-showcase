import {
  ArrowRight,
  Bot,
  Code2,
  Database,
  Gauge,
  Globe2,
  Microscope,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../lib/cn'
import type { WorkspaceTab } from '../lib/userSettings'

type WorkspaceGuideProps = {
  activeTab: WorkspaceTab
  onNavigate: (tab: WorkspaceTab) => void
}

type GuideMeta = {
  label: string
  summary: string
  icon: LucideIcon
  primaryAction?: {
    label: string
    tab: WorkspaceTab
  }
}

const workspaceMeta: Record<WorkspaceTab, GuideMeta> = {
  editor: {
    label: 'Studio',
    summary: 'Build, run, inspect.',
    icon: Code2,
    primaryAction: { label: 'Optimize', tab: 'optimizer' },
  },
  optimizer: {
    label: 'Lab',
    summary: 'Search parameters.',
    icon: Gauge,
    primaryAction: { label: 'Open Bots', tab: 'bots' },
  },
  research: {
    label: 'Research',
    summary: 'Inspect strategy state.',
    icon: Microscope,
    primaryAction: { label: 'Open Lab', tab: 'optimizer' },
  },
  bots: {
    label: 'Bots',
    summary: 'Monitor, control, intervene.',
    icon: Bot,
    primaryAction: { label: 'Open Lab', tab: 'optimizer' },
  },
  library: {
    label: 'Import',
    summary: 'Find scripts for Studio.',
    icon: Globe2,
    primaryAction: { label: 'Open Studio', tab: 'editor' },
  },
  imports: {
    label: 'Debug',
    summary: 'Review imported corpus.',
    icon: Database,
    primaryAction: { label: 'Open Studio', tab: 'editor' },
  },
}

const workflowTabs = [
  { id: 'editor', label: 'Studio', caption: 'Build', icon: Code2 },
  { id: 'research', label: 'Research', caption: 'Inspect', icon: Microscope },
  { id: 'optimizer', label: 'Lab', caption: 'Optimize', icon: Gauge },
  { id: 'bots', label: 'Bots', caption: 'Operate', icon: Bot },
] satisfies Array<{
  id: WorkspaceTab
  label: string
  caption: string
  icon: LucideIcon
}>

export default function WorkspaceGuide({ activeTab, onNavigate }: WorkspaceGuideProps) {
  const meta = workspaceMeta[activeTab]
  const primaryAction = meta.primaryAction
  const ActiveIcon = meta.icon

  return (
    <div className="border-b border-white/5 px-3 py-2 sm:px-4">
      <div className="flex min-h-10 flex-wrap items-center gap-2 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.34)] px-3 py-2 text-xs shadow-[inset_0_1px_0_hsl(var(--foreground)/0.03)]">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.52)] text-[hsl(var(--primary)/0.92)]">
            <ActiveIcon size={14} />
          </span>
          <span className="shrink-0 font-semibold text-foreground">{meta.label}</span>
          <span className="hidden min-w-0 truncate text-muted-foreground md:inline">
            {meta.summary}
          </span>
        </div>

        <div
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.46)] p-1"
          aria-label="Strategy workflow"
        >
          {workflowTabs.map((item, index) => {
            const Icon = item.icon
            const isActive = item.id === activeTab
            return (
              <div key={item.id} className="flex items-center gap-1">
                {index > 0 ? (
                  <ArrowRight size={12} className="hidden text-muted-foreground/60 sm:block" />
                ) : null}
                <button
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={cn(
                    'inline-flex min-h-8 shrink-0 items-center gap-2 rounded-md px-2.5 py-1 text-left transition',
                    isActive
                      ? 'bg-[hsl(var(--surface-soft)/0.9)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]'
                      : 'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.58)] hover:text-foreground',
                  )}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon
                    size={13}
                    className={isActive ? 'text-[hsl(var(--primary)/0.92)]' : undefined}
                  />
                  <span className="font-medium">{item.label}</span>
                  <span className="hidden text-[11px] text-muted-foreground lg:inline">
                    {item.caption}
                  </span>
                </button>
              </div>
            )
          })}
        </div>

        {primaryAction ? (
          <button
            type="button"
            onClick={() => onNavigate(primaryAction.tab)}
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md border border-border/65 bg-[hsl(var(--surface-soft)/0.54)] px-2.5 py-1 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.78)]"
          >
            {primaryAction.label}
            <ArrowRight size={13} />
          </button>
        ) : null}
      </div>
    </div>
  )
}
