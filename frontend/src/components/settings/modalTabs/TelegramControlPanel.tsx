import { Bot, Clock3, Link2, Mic2, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react'
import Button from '../../ui/Button'
import { SettingsActionBar, SettingsCard, StatusPill } from '../SettingsModalLayout'
import TelegramControlPreviewLab from './TelegramControlPreviewLab'
import type { TelegramSettingsController } from './telegramSettingsController'

type TelegramControlPanelProps = {
  controller: TelegramSettingsController
}

const COMMANDS = [
  '/help',
  '/strategies',
  '/status <strategy_id>',
  '/bot_status <bot_id>',
  '/scan_run <strategy_id>',
  '/jobs',
  '/confirm <id>',
]

const CAPABILITIES = [
  {
    icon: ShieldCheck,
    label: 'Ops gated commands',
    detail: 'Confirmation + audit',
  },
  {
    icon: Mic2,
    label: 'Voice commands',
    detail: 'Shared transcription',
  },
  {
    icon: Sparkles,
    label: 'AI routing',
    detail: 'Allowed capabilities',
  },
]

export default function TelegramControlPanel({ controller }: TelegramControlPanelProps) {
  const expiryLabel = formatExpiry(controller.botLinkExpiresAt)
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
          <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  <Link2 size={13} />
                  Link session
                </div>
                <div className="mt-2 space-y-1 text-sm text-foreground">
                  <div className="truncate">
                    Chat: <span className="font-mono">{controller.linkedChatId ?? 'not linked'}</span>
                  </div>
                  <div className="truncate">
                    Bot: <span className="font-mono">{controller.linkedBotLabel ?? 'not resolved'}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 text-right text-xs text-muted-foreground">
                <span className="font-mono">{controller.botLinkSessionId ?? 'no active session'}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock3 size={12} />
                  {expiryLabel}
                </span>
              </div>
            </div>

            {controller.botLinkCode ? (
              <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5 text-muted-foreground">
                <div>
                  Start code: <span className="font-mono text-foreground">{controller.botLinkCode}</span>
                </div>
                {controller.botLinkUrl ? (
                  <a
                    className="mt-1 block truncate text-primary hover:underline"
                    href={controller.botLinkUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {controller.botLinkUrl}
                  </a>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void controller.handlePrepareBotLink()}
                disabled={controller.linkingBot || !controller.canTestBot}
              >
                <RefreshCw size={13} />
                {controller.linkingBot ? 'Preparing...' : 'New session'}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void controller.handleCompleteBotLink()}
                disabled={controller.linkingBot || !controller.canTestBot}
              >
                <Link2 size={13} />
                {controller.linkingBot ? 'Linking...' : 'Complete link'}
              </Button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {CAPABILITIES.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.label}
                  className="min-h-[116px] rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <Icon size={15} className="text-primary" />
                    {item.label}
                  </div>
                  <div className="mt-2 text-xs leading-5 text-muted-foreground">{item.detail}</div>
                </div>
              )
            })}
          </div>

          <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
            <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              MVP command set
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {COMMANDS.map((command) => (
                <span
                  key={command}
                  className="rounded-md border border-border/65 bg-background/25 px-2 py-1 font-mono text-[11px] text-foreground"
                >
                  {command}
                </span>
              ))}
            </div>
          </div>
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

function formatExpiry(seconds: number | null) {
  if (!seconds) return 'no expiry'

  const expiresAt = new Date(seconds * 1000)
  if (Number.isNaN(expiresAt.getTime())) return 'invalid expiry'

  return expiresAt.toLocaleString()
}
