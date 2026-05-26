import { useEffect } from 'react'
import TelegramControlPanel from './TelegramControlPanel'
import { useTelegramSettingsController } from './telegramSettingsController'

export default function TelegramControlSurface() {
  const controller = useTelegramSettingsController()
  const { refreshInboundEvents } = controller

  useEffect(() => {
    void refreshInboundEvents()
  }, [refreshInboundEvents])

  return <TelegramControlPanel controller={controller} />
}
