import TelegramConnectPanel from './TelegramConnectPanel'
import TelegramControlPanel from './TelegramControlPanel'
import TelegramTemplateStudio from './TelegramTemplateStudio'
import { useTelegramSettingsController } from './telegramSettingsController'

export function TelegramSettingsTab({
  canManageTelegram = true,
  showTemplates = true,
  showControl = true,
}: {
  canManageTelegram?: boolean
  showTemplates?: boolean
  showControl?: boolean
}) {
  const controller = useTelegramSettingsController()

  return (
    <div className="space-y-4 pb-8">
      <TelegramConnectPanel canManageTelegram={canManageTelegram} controller={controller} />

      {showControl ? <TelegramControlPanel controller={controller} /> : null}

      {showTemplates ? <TelegramTemplateStudio /> : null}
    </div>
  )
}
