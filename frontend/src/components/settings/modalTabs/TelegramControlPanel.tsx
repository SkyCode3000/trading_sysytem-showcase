import { Bot } from 'lucide-react'
import { SettingsActionBar, SettingsCard, StatusPill } from '../SettingsModalLayout'
import { TelegramControlCapabilitiesGrid } from './TelegramControlCapabilitiesGrid'
import { TelegramControlCommandSetCard } from './TelegramControlCommandSetCard'
import { TelegramControlLinkSessionCard } from './TelegramControlLinkSessionCard'
import { TelegramControlPolicySection } from './TelegramControlPolicySection'
import TelegramControlPreviewLab from './TelegramControlPreviewLab'
import type { TelegramSettingsController } from './telegramSettingsController'

type TelegramControlPanelProps = {
  controller: TelegramSettingsController
}

export default function TelegramControlPanel({ controller }: TelegramControlPanelProps) {
  const linked = Boolean(controller.linkedChatId)

  return (
    <SettingsCard className="overflow-hidden bg-[hsl(var(--surface-soft)/0.16)] p-0">
      <div className="border-b border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Bot size={15} className="text-primary" />
              Telegram Control
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusPill
              active={linked}
              activeLabel="Chat linked"
              inactiveLabel="Chat not linked"
            />
            <StatusPill
              active={controller.deliveryReady}
              activeLabel="Delivery ready"
              inactiveLabel="Delivery offline"
            />
          </div>
        </div>
      </div>

      <div className="grid gap-4 px-4 py-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.9fr)]">
        <div className="space-y-4">
          <TelegramControlLinkSessionCard controller={controller} linked={linked} />
          <TelegramControlCapabilitiesGrid />
          <TelegramControlPolicySection controller={controller} />
          <TelegramControlCommandSetCard />
        </div>

        <TelegramControlPreviewLab controller={controller} />
      </div>

      <SettingsActionBar
        note="Telegram Control requests are user-bound, policy-checked and audited."
        className="m-4 mt-0"
      />
    </SettingsCard>
  )
}
