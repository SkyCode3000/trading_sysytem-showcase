import TelegramControlPanel from './TelegramControlPanel'
import { useTelegramSettingsController } from './telegramSettingsController'

export default function TelegramControlSurface() {
  const controller = useTelegramSettingsController()
  return <TelegramControlPanel controller={controller} />
}
