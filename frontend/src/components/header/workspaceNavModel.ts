import {
  Bot,
  Code2,
  Database,
  Gauge,
  Globe2,
  Microscope,
  Send,
  ShieldCheck,
} from 'lucide-react'
import type { TranslationKey } from '../../i18n'
import type { WorkspaceTab } from '../../lib/userSettings'

export type WorkspaceNavItem = {
  id: WorkspaceTab
  label: string
  labelKey: TranslationKey
  shortLabel?: string
  shortLabelKey?: TranslationKey
  icon: typeof Code2
  description?: string
  descriptionKey: TranslationKey
}

export const MAIN_WORKSPACE_TABS = [
  {
    id: 'strategies',
    label: 'Strategies',
    labelKey: 'workspace.strategies.label',
    icon: Microscope,
    description: 'Strategy passport hub',
    descriptionKey: 'workspace.strategies.description',
  },
  {
    id: 'studio',
    label: 'Studio',
    labelKey: 'workspace.studio.label',
    icon: Code2,
    description: 'Build and test strategies',
    descriptionKey: 'workspace.studio.description',
  },
  {
    id: 'scan',
    label: 'Scan',
    labelKey: 'workspace.scan.label',
    icon: Gauge,
    description: 'Search parameters',
    descriptionKey: 'workspace.scan.description',
  },
  {
    id: 'bots',
    label: 'Bots',
    labelKey: 'workspace.bots.label',
    icon: Bot,
    description: 'Monitor and control running bots',
    descriptionKey: 'workspace.bots.description',
  },
  {
    id: 'telegram',
    label: 'Telegram',
    labelKey: 'workspace.telegram.label',
    icon: Send,
    description: 'Bots, templates and delivery',
    descriptionKey: 'workspace.telegram.description',
  },
] satisfies WorkspaceNavItem[]

export const IMPORT_WORKSPACE: WorkspaceNavItem = {
  id: 'library',
  label: 'TV Library',
  labelKey: 'workspace.library.label',
  shortLabel: 'Import',
  shortLabelKey: 'workspace.library.shortLabel',
  icon: Globe2,
  description: 'Find and import public TradingView scripts',
  descriptionKey: 'workspace.library.description',
}

export const DEBUG_WORKSPACES = [
  {
    id: 'imports',
    label: 'Imported Corpus',
    labelKey: 'workspace.imports.label',
    shortLabel: 'Corpus',
    shortLabelKey: 'workspace.imports.shortLabel',
    icon: Database,
    description: 'Internal corpus, collector and parity diagnostics',
    descriptionKey: 'workspace.imports.description',
  },
] satisfies WorkspaceNavItem[]

export const ADMIN_WORKSPACE: WorkspaceNavItem = {
  id: 'admin',
  label: 'Admin',
  labelKey: 'workspace.admin.label',
  icon: ShieldCheck,
  description: 'Users, roles and audit trail',
  descriptionKey: 'workspace.admin.description',
}

export const WORKSPACE_TITLE_META = {
  strategies: {
    primary: 'Strategies',
    primaryKey: 'workspace.strategies.titlePrimary',
    secondary: 'Passport Hub',
    secondaryKey: 'workspace.strategies.titleSecondary',
    icon: Microscope,
  },
  studio: {
    primary: 'Studio',
    primaryKey: 'workspace.studio.titlePrimary',
    secondary: null,
    icon: Code2,
  },
  scan: {
    primary: 'Scan',
    primaryKey: 'workspace.scan.titlePrimary',
    secondary: 'Parameter Search',
    secondaryKey: 'workspace.scan.titleSecondary',
    icon: Gauge,
  },
  bots: {
    primary: 'Bots',
    primaryKey: 'workspace.bots.titlePrimary',
    secondary: 'Monitor & Automate',
    secondaryKey: 'workspace.bots.titleSecondary',
    icon: Bot,
  },
  telegram: {
    primary: 'Telegram',
    primaryKey: 'workspace.telegram.titlePrimary',
    secondary: 'Delivery OS',
    secondaryKey: 'workspace.telegram.titleSecondary',
    icon: Send,
  },
  library: {
    primary: 'Import',
    primaryKey: 'workspace.library.titlePrimary',
    secondary: 'TradingView Library',
    secondaryKey: 'workspace.library.titleSecondary',
    icon: Globe2,
  },
  imports: {
    primary: 'Debug',
    primaryKey: 'workspace.imports.titlePrimary',
    secondary: 'Import Diagnostics',
    secondaryKey: 'workspace.imports.titleSecondary',
    icon: Database,
  },
  admin: {
    primary: 'Admin',
    primaryKey: 'workspace.admin.titlePrimary',
    secondary: 'Access Control',
    secondaryKey: 'workspace.admin.titleSecondary',
    icon: ShieldCheck,
  },
} satisfies Record<
  WorkspaceTab,
  {
    primary: string
    primaryKey: TranslationKey
    secondary: string | null
    secondaryKey?: TranslationKey
    icon: typeof Code2
  }
>

export const navControlClassName =
  'inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-all'

export const navControlStateClassName = (active: boolean) =>
  active
    ? 'border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.92)] text-foreground shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04),0_8px_18px_hsl(var(--shadow)/0.14)]'
    : 'border border-transparent text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.88)] hover:text-foreground'

export const dropdownButtonClassName =
  'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[hsl(var(--surface-soft)/0.55)]'
