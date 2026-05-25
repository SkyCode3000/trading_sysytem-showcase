import type { Dispatch, SetStateAction } from 'react'
import NotificationChannelsSection from './NotificationChannelsSection'
import NotificationDeliveryFooter from './NotificationDeliveryFooter'
import NotificationDeliverySummary from './NotificationDeliverySummary'
import NotificationEventGroupsSection from './NotificationEventGroupsSection'
import type { SettingsDraft } from './notificationTypes'

type NotificationsDeliveryPanelProps = {
  draft: SettingsDraft
  setDraft: Dispatch<SetStateAction<SettingsDraft>>
  enabledEventCount: number
  enabledGroupCount: number
  isSavingSettings: boolean
  onSave: () => void
}

export default function NotificationsDeliveryPanel({
  draft,
  setDraft,
  enabledEventCount,
  enabledGroupCount,
  isSavingSettings,
  onSave,
}: NotificationsDeliveryPanelProps) {
  return (
    <div className="space-y-4">
      <NotificationDeliverySummary
        draft={draft}
        enabledEventCount={enabledEventCount}
        enabledGroupCount={enabledGroupCount}
      />
      <NotificationChannelsSection draft={draft} setDraft={setDraft} />
      <NotificationEventGroupsSection draft={draft} setDraft={setDraft} />
      <NotificationDeliveryFooter
        enabledEventCount={enabledEventCount}
        enabledGroupCount={enabledGroupCount}
        isSavingSettings={isSavingSettings}
        onSave={onSave}
      />
    </div>
  )
}
