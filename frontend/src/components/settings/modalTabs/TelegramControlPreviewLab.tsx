import { TelegramControlAiPreviewSection } from './TelegramControlAiPreviewSection'
import { TelegramControlAiRunsSection } from './TelegramControlAiRunsSection'
import { TelegramControlInboundAuditSection } from './TelegramControlInboundAuditSection'
import { TelegramControlInboundPreviewSection } from './TelegramControlInboundPreviewSection'
import type { TelegramSettingsController } from './telegramSettingsController'

type TelegramControlPreviewLabProps = {
  controller: TelegramSettingsController
}

export default function TelegramControlPreviewLab({ controller }: TelegramControlPreviewLabProps) {
  return (
    <div className="space-y-4">
      <TelegramControlAiPreviewSection controller={controller} />
      <TelegramControlAiRunsSection controller={controller} />
      <TelegramControlInboundPreviewSection controller={controller} />
      <TelegramControlInboundAuditSection controller={controller} />
    </div>
  )
}
