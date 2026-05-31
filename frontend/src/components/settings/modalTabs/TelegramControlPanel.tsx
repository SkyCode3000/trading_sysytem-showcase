import {
  Bot,
  Clock3,
  Link2,
  Mic2,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react'
import Button from '../../ui/Button'
import Checkbox from '../../ui/Checkbox'
import Input from '../../ui/Input'
import Switch from '../../ui/Switch'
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

const AI_MODES = [
  { id: 'answer', label: 'Answer' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'explain', label: 'Explain' },
  { id: 'route', label: 'Route' },
  { id: 'draft', label: 'Draft' },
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
                {controller.linkingBot ? 'Preparing...' : 'Refresh code'}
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
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void controller.clearControlContext()}
                disabled={controller.clearingControlContext || !linked}
              >
                <Trash2 size={13} />
                {controller.clearingControlContext ? 'Clearing...' : 'Clear context'}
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
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <SlidersHorizontal size={15} className="text-primary" />
                Control policy
              </div>
              <StatusPill
                active={controller.controlSettings?.settings.enabled ?? false}
                activeLabel="Enabled"
                inactiveLabel="Disabled"
              />
            </div>

            {controller.controlSettingsError ? (
              <div className="mt-3 rounded-[12px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {controller.controlSettingsError}
              </div>
            ) : null}
            {controller.controlSettingsMessage ? (
              <div className="mt-3 rounded-[12px] border border-primary/25 bg-primary/10 px-3 py-2 text-xs text-primary">
                {controller.controlSettingsMessage}
              </div>
            ) : null}

            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <PolicySwitch
                label="Telegram Control"
                checked={controller.controlSettings?.settings.enabled ?? true}
                disabled={controller.savingControlSettings}
                onChange={(enabled) => void controller.updateControlSettings({ enabled })}
              />
              <PolicySwitch
                label="Telegram AI"
                checked={controller.controlSettings?.settings.ai_enabled ?? true}
                disabled={controller.savingControlSettings}
                onChange={(ai_enabled) => void controller.updateControlSettings({ ai_enabled })}
              />
              <PolicySwitch
                label="Voice commands"
                checked={controller.controlSettings?.settings.voice_enabled ?? false}
                disabled={controller.savingControlSettings}
                onChange={(voice_enabled) => void controller.updateControlSettings({ voice_enabled })}
              />
              <PolicySwitch
                label="Group chats read-only"
                checked={controller.controlSettings?.settings.group_chats_read_only ?? true}
                disabled={controller.savingControlSettings}
                onChange={(group_chats_read_only) =>
                  void controller.updateControlSettings({ group_chats_read_only })
                }
              />
            </div>

            <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_160px]">
              <div className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2">
                <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  AI modes
                </div>
                <div className="mt-2 flex flex-wrap gap-3">
                  {AI_MODES.map((mode) => (
                    <Checkbox
                      key={mode.id}
                      checked={Boolean(
                        controller.controlSettings?.settings.allowed_ai_modes.includes(mode.id),
                      )}
                      disabled={controller.savingControlSettings}
                      onChange={(checked) => controller.toggleAiMode(mode.id, checked)}
                      label={mode.label}
                      labelClassName="text-xs"
                    />
                  ))}
                </div>
              </div>
              <label className="block rounded-[12px] border border-border/60 bg-background/25 px-3 py-2">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  Context TTL
                </span>
                <div className="mt-2 flex gap-2">
                  <Input
                    className="h-9"
                    type="number"
                    min={1}
                    max={720}
                    value={controller.contextTtlDraft}
                    disabled={controller.savingControlSettings}
                    onChange={(event) => controller.setContextTtlDraft(event.target.value)}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void controller.saveControlContextTtl()}
                    disabled={
                      controller.savingControlSettings ||
                      controller.contextTtlDraft ===
                        String(controller.controlSettings?.settings.context_ttl_hours ?? 24)
                    }
                  >
                    <Save size={13} />
                    Save
                  </Button>
                </div>
              </label>
            </div>

            <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2">
              <div className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Command groups
              </div>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {(controller.controlSettings?.command_groups ?? []).map((group) => (
                  <Checkbox
                    key={group.id}
                    checked={Boolean(
                      controller.controlSettings?.settings.allowed_command_groups.includes('*') ||
                        controller.controlSettings?.settings.allowed_command_groups.includes(group.id),
                    )}
                    disabled={controller.savingControlSettings}
                    onChange={(checked) => controller.toggleCommandGroup(group.id, checked)}
                    label={`${group.label} (${group.capabilities.length})`}
                    labelClassName="text-xs"
                  />
                ))}
              </div>
            </div>

            <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5 text-muted-foreground">
              Speech: <span className="font-mono text-foreground">{controller.controlSettings?.speech.provider ?? 'unknown'}</span>
              {' · '}
              {controller.controlSettings?.speech.message ?? 'health not loaded'}
              {controller.controlSettings?.speech.ffmpeg_available === false ? ' · ffmpeg missing' : ''}
            </div>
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

function PolicySwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2">
      <span className="text-xs font-medium text-foreground">{label}</span>
      <Switch checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  )
}

function formatExpiry(seconds: number | null) {
  if (!seconds) return 'no expiry'

  const expiresAt = new Date(seconds * 1000)
  if (Number.isNaN(expiresAt.getTime())) return 'invalid expiry'

  return expiresAt.toLocaleString()
}
