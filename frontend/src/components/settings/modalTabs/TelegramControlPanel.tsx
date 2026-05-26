import {
  Bot,
  Clock3,
  Link2,
  Mic2,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'
import type { TelegramControlAiPreviewResponse } from '../../../lib/api'
import Button from '../../ui/Button'
import Textarea from '../../ui/Textarea'
import { SettingsActionBar, SettingsCard, StatusPill } from '../SettingsModalLayout'

type TelegramControlPanelProps = {
  deliveryReady: boolean
  personalReady: boolean
  fallbackReady: boolean
  canTestBot: boolean
  linkingBot: boolean
  botLinkUrl: string | null
  botLinkCode: string | null
  botLinkSessionId: string | null
  botLinkExpiresAt: number | null
  linkedChatId: string | null
  linkedBotLabel: string | null
  aiPreviewText: string
  setAiPreviewText: Dispatch<SetStateAction<string>>
  previewingAi: boolean
  aiPreview: TelegramControlAiPreviewResponse | null
  aiPreviewError: string | null
  canPreviewAi: boolean
  handlePrepareBotLink: () => Promise<void>
  handleCompleteBotLink: () => Promise<void>
  handlePreviewTelegramAi: () => Promise<void>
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

export default function TelegramControlPanel({
  deliveryReady,
  personalReady,
  fallbackReady,
  canTestBot,
  linkingBot,
  botLinkUrl,
  botLinkCode,
  botLinkSessionId,
  botLinkExpiresAt,
  linkedChatId,
  linkedBotLabel,
  aiPreviewText,
  setAiPreviewText,
  previewingAi,
  aiPreview,
  aiPreviewError,
  canPreviewAi,
  handlePrepareBotLink,
  handleCompleteBotLink,
  handlePreviewTelegramAi,
}: TelegramControlPanelProps) {
  const expiryLabel = formatExpiry(botLinkExpiresAt)
  const linked = Boolean(linkedChatId)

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
              active={deliveryReady}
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
                    Chat: <span className="font-mono">{linkedChatId ?? 'not linked'}</span>
                  </div>
                  <div className="truncate">
                    Bot: <span className="font-mono">{linkedBotLabel ?? 'not resolved'}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-col items-end gap-1 text-right text-xs text-muted-foreground">
                <span className="font-mono">{botLinkSessionId ?? 'no active session'}</span>
                <span className="inline-flex items-center gap-1">
                  <Clock3 size={12} />
                  {expiryLabel}
                </span>
              </div>
            </div>

            {botLinkCode ? (
              <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5 text-muted-foreground">
                <div>
                  Start code: <span className="font-mono text-foreground">{botLinkCode}</span>
                </div>
                {botLinkUrl ? (
                  <a
                    className="mt-1 block truncate text-primary hover:underline"
                    href={botLinkUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {botLinkUrl}
                  </a>
                ) : null}
              </div>
            ) : null}

            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handlePrepareBotLink()}
                disabled={linkingBot || !canTestBot}
              >
                <RefreshCw size={13} />
                {linkingBot ? 'Preparing...' : 'New session'}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleCompleteBotLink()}
                disabled={linkingBot || !canTestBot}
              >
                <Link2 size={13} />
                {linkingBot ? 'Linking...' : 'Complete link'}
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

        <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Sparkles size={15} className="text-primary" />
                AI preview
              </div>
            </div>
            <StatusPill
              active={personalReady || fallbackReady}
              activeLabel="Bot ready"
              inactiveLabel="Bot missing"
            />
          </div>

          <Textarea
            value={aiPreviewText}
            onChange={(event) => setAiPreviewText(event.target.value)}
            rows={4}
            className="mt-3 resize-none"
          />

          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => void handlePreviewTelegramAi()}
            disabled={previewingAi || !canPreviewAi}
          >
            <PlayCircle size={13} />
            {previewingAi ? 'Previewing...' : 'Preview AI'}
          </Button>

          {aiPreviewError ? (
            <div className="mt-3 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs leading-5 text-[hsl(var(--tv-red))]">
              {aiPreviewError}
            </div>
          ) : null}

          {aiPreview ? (
            <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
              <PreviewRow label="Source" value={aiPreview.source} />
              <PreviewRow label="Mode" value={aiPreview.intent.mode} />
              <PreviewRow
                label="Capability"
                value={aiPreview.intent.proposed_capability_id ?? 'answer only'}
              />
              <PreviewRow
                label="Confirm"
                value={aiPreview.intent.requires_confirmation ? 'required' : 'not required'}
              />
              <div className="border-t border-border/50 pt-2 text-muted-foreground">
                {aiPreview.intent.answer ?? aiPreview.intent.redacted_preview}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <SettingsActionBar
        note="Telegram Control requests are user-bound, policy-checked and audited."
        className="m-4 mt-0"
      />
    </SettingsCard>
  )
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate font-mono text-foreground">{value}</span>
    </div>
  )
}

function formatExpiry(seconds: number | null) {
  if (!seconds) return 'no expiry'

  const expiresAt = new Date(seconds * 1000)
  if (Number.isNaN(expiresAt.getTime())) return 'invalid expiry'

  return expiresAt.toLocaleString()
}
