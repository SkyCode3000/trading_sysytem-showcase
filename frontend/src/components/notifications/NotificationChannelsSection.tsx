import type { Dispatch, SetStateAction } from 'react'
import { useI18n } from '../../i18n'
import Switch from '../ui/Switch'
import type { SettingsDraft } from './notificationTypes'

type NotificationChannelsSectionProps = {
  draft: SettingsDraft
  setDraft: Dispatch<SetStateAction<SettingsDraft>>
}

export default function NotificationChannelsSection({
  draft,
  setDraft,
}: NotificationChannelsSectionProps) {
  const { t } = useI18n()
  return (
    <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
      <div className="text-sm font-semibold text-foreground">{t('notifications.channels')}</div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-foreground">{t('notifications.inAppInbox')}</div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">
                {t('notifications.inAppInboxCopy')}
              </div>
            </div>
            <Switch
              checked={draft.channels.in_app_enabled}
              onChange={(checked) =>
                setDraft((current) => ({
                  ...current,
                  channels: { ...current.channels, in_app_enabled: checked },
                }))
              }
            />
          </div>
        </div>
      </div>
    </section>
  )
}
