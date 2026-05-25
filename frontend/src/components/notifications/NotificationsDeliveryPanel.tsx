import type { Dispatch, SetStateAction } from 'react'
import type { NotificationSettingsResponse } from '../../lib/api'
import type { SettingsTab } from '../SettingsModal'
import DeliveryMonitorPanel from './DeliveryMonitorPanel'
import NotificationChannelsSection from './NotificationChannelsSection'
import NotificationDeliveryFooter from './NotificationDeliveryFooter'
import NotificationDeliverySummary from './NotificationDeliverySummary'
import NotificationEventGroupsSection from './NotificationEventGroupsSection'
import type { SettingsDraft } from './notificationTypes'

type NotificationsDeliveryPanelProps = {
  draft: SettingsDraft
  setDraft: Dispatch<SetStateAction<SettingsDraft>>
  settings: NotificationSettingsResponse | null
  enabledEventCount: number
  enabledGroupCount: number
  telegramReady: boolean
  isTestingTelegram: boolean
  isSavingSettings: boolean
  onOpenSettings?: (tab: SettingsTab) => void
  onSendTest: () => void
  onSave: () => void
}

export default function NotificationsDeliveryPanel({
  draft,
  setDraft,
  settings,
  enabledEventCount,
  enabledGroupCount,
  telegramReady,
  isTestingTelegram,
  isSavingSettings,
  onOpenSettings,
  onSendTest,
  onSave,
}: NotificationsDeliveryPanelProps) {
  return (
    <div className="space-y-4">
      <NotificationDeliverySummary
        draft={draft}
        settings={settings}
        enabledEventCount={enabledEventCount}
        enabledGroupCount={enabledGroupCount}
      />
      <NotificationChannelsSection
        draft={draft}
        setDraft={setDraft}
        settings={settings}
        telegramReady={telegramReady}
        isTestingTelegram={isTestingTelegram}
        onOpenSettings={onOpenSettings}
        onSendTest={onSendTest}
      />
      <DeliveryMonitorPanel />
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
