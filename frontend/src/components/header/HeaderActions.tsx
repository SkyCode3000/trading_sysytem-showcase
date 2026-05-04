import { Activity, Bell, MessageSquare, Settings } from 'lucide-react'
import type { ThemeDefinition } from '../../lib/themes'
import type { AuxPanel } from '../../lib/userSettings'
import IconButton from '../ui/IconButton'
import Select from '../ui/Select'

type HeaderActionsProps = {
  auxPanel?: AuxPanel
  unreadCount: number
  themeId: string
  themes: ThemeDefinition[]
  onToggleNotificationsPanel?: () => void
  onToggleAiPanel?: () => void
  onToggleMonitorPanel?: () => void
  onOpenSettings?: () => void
  onSetTheme: (themeId: string) => void
}

export default function HeaderActions({
  auxPanel,
  unreadCount,
  themeId,
  themes,
  onToggleNotificationsPanel,
  onToggleAiPanel,
  onToggleMonitorPanel,
  onOpenSettings,
  onSetTheme,
}: HeaderActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
      <button
        type="button"
        onClick={onToggleNotificationsPanel}
        title="Notifications"
        className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-all ${
          auxPanel === 'notifications'
            ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
            : 'border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)] hover:text-foreground'
        }`}
      >
        <span className="relative inline-flex">
          <Bell size={18} />
          {unreadCount > 0 ? (
            <span className="absolute -right-2 -top-2 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.92)] px-1 text-[10px] font-semibold leading-none text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </span>
      </button>
      <IconButton icon={<Settings size={18} />} title="Settings" onClick={onOpenSettings} />
      <button
        type="button"
        onClick={onToggleAiPanel}
        title="AI Assistant"
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
          auxPanel === 'ai'
            ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
            : 'border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
        }`}
      >
        <MessageSquare size={14} />
        <span>AI</span>
      </button>
      <button
        type="button"
        onClick={onToggleMonitorPanel}
        title="System Monitor"
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
          auxPanel === 'monitor'
            ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
            : 'border-border/70 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground hover:border-primary/25 hover:text-foreground'
        }`}
      >
        <Activity size={14} />
        <span>Monitor</span>
      </button>
      <label className="flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-1.5 text-xs text-muted-foreground">
        <span className="hidden sm:inline">Theme</span>
        <Select
          value={themeId}
          onChange={(event) => onSetTheme(event.target.value)}
          className="h-auto min-w-[108px] border-none bg-transparent px-0 py-0 text-xs font-medium text-foreground shadow-none focus-visible:ring-0"
          title="Theme"
        >
          {themes.map((theme) => (
            <option key={theme.id} value={theme.id}>
              {theme.label}
            </option>
          ))}
        </Select>
      </label>
    </div>
  )
}
