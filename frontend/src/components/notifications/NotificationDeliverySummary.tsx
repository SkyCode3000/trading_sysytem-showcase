import { Workflow } from 'lucide-react'
import type { NotificationSettingsResponse } from '../../lib/api'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  return (
    <section className="rounded-[18px] border border-border/60 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface)/0.95))] p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{t('notifications.deliveryCenter')}</div>
          <div className="mt-1 text-sm leading-6 text-muted-foreground">
            {t('notifications.deliveryCenterCopy')}
          </div>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary/90">
          <Workflow size={12} />
          {t('notifications.activeEvents', { count: enabledEventCount })}
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <SummaryCard
          title={t('notifications.inAppInbox')}
          value={draft.channels.in_app_enabled ? t('notifications.enabled') : t('notifications.muted')}
          detail={t('notifications.inAppDetail')}
        />
        <SummaryCard
          title="Telegram"
          value={draft.channels.telegram_enabled ? t('notifications.enabled') : t('notifications.disabled')}
          detail={telegramSourceLabel(t, settings?.channels?.telegram_source)}
        />
        <SummaryCard
          title={t('notifications.groups')}
          value={`${enabledGroupCount} / ${GROUP_DEFINITIONS.length}`}
          detail={t('notifications.groupsDetail')}
        />
      </div>
    </section>
  )
}
