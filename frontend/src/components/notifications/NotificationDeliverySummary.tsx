import { Workflow } from 'lucide-react'
import type { NotificationSettingsResponse } from '../../lib/api'
import { GROUP_DEFINITIONS, telegramSourceLabel } from './notificationSettings'
import type { SettingsDraft } from './notificationTypes'
import { SummaryCard } from './SummaryCard'

type NotificationDeliverySummaryProps = {
  draft: SettingsDraft
  settings: NotificationSettingsResponse | null
  enabledEventCount: number
  enabledGroupCount: number
}

export default function NotificationDeliverySummary({
  draft,
  settings,
  enabledEventCount,
  enabledGroupCount,
}: NotificationDeliverySummaryProps) {
  return (
    <section className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.95))] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">Delivery control center</div>
          <div className="mt-1 text-sm leading-6 text-muted-foreground">
            Route long-running workflow events to the in-app inbox and Telegram with precise per-event controls.
          </div>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary/90">
          <Workflow size={12} />
          {enabledEventCount} active events
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <SummaryCard
          title="In-app"
          value={draft.channels.in_app_enabled ? 'Enabled' : 'Muted'}
          detail="Controls inbox creation and unread badge updates."
        />
        <SummaryCard
          title="Telegram"
          value={draft.channels.telegram_enabled ? 'Enabled' : 'Disabled'}
          detail={telegramSourceLabel(settings?.channels?.telegram_source)}
        />
        <SummaryCard
          title="Groups"
          value={`${enabledGroupCount} / ${GROUP_DEFINITIONS.length}`}
          detail="High-level switches for compile, optimizer and bots."
        />
      </div>
    </section>
  )
}
