import {
  Bot,
  Code2,
  Database,
  Gauge,
  Globe2,
  Microscope,
} from 'lucide-react'
import type { WorkspaceTab } from '../../lib/userSettings'

export type WorkspaceNavItem = {
  id: WorkspaceTab
  label: string
  shortLabel?: string
  icon: typeof Code2
  description?: string
}

export const MAIN_WORKSPACE_TABS = [
  { id: 'strategies', label: 'Strategies', icon: Microscope, description: 'Strategy passport hub' },
  { id: 'studio', label: 'Studio', icon: Code2, description: 'Build and test strategies' },
  { id: 'scan', label: 'Scan', icon: Gauge, description: 'Search parameters' },
  { id: 'bots', label: 'Bots', icon: Bot, description: 'Monitor and control running bots' },
] satisfies WorkspaceNavItem[]

export const IMPORT_WORKSPACE: WorkspaceNavItem = {
  id: 'library',
  label: 'TV Library',
  shortLabel: 'Import',
  icon: Globe2,
  description: 'Find and import public TradingView scripts',
}

export const DEBUG_WORKSPACES = [
  {
    id: 'imports',
    label: 'Imported Corpus',
    shortLabel: 'Corpus',
    icon: Database,
    description: 'Internal corpus, collector and parity diagnostics',
  },
] satisfies WorkspaceNavItem[]

export const WORKSPACE_TITLE_META = {
  strategies: { primary: 'Strategies', secondary: 'Passport Hub', icon: Microscope },
  studio: { primary: 'Studio', secondary: null, icon: Code2 },
  scan: { primary: 'Scan', secondary: 'Parameter Search', icon: Gauge },
  bots: { primary: 'Bots', secondary: 'Monitor & Automate', icon: Bot },
  library: { primary: 'Import', secondary: 'TradingView Library', icon: Globe2 },
  imports: { primary: 'Debug', secondary: 'Import Diagnostics', icon: Database },
} satisfies Record<WorkspaceTab, { primary: string; secondary: string | null; icon: typeof Code2 }>

export const navControlClassName =
  'inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all'

export const navControlStateClassName = (active: boolean) =>
  active
    ? 'border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.92)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04),0_8px_18px_hsl(var(--shadow)/0.14)]'
    : 'border border-transparent text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.88)] hover:text-foreground'

export const dropdownButtonClassName =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[hsl(var(--surface-soft)/0.55)]'
