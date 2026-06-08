import { Save, SlidersHorizontal } from 'lucide-react'
import Button from '../../ui/Button'
import Checkbox from '../../ui/Checkbox'
import Input from '../../ui/Input'
import { StatusPill } from '../SettingsModalLayout'
import { TELEGRAM_CONTROL_AI_MODES } from './TelegramControlPanelModel'
import { TelegramControlPolicySwitch } from './TelegramControlPolicySwitch'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlPolicySection({
  controller,
}: {
  controller: TelegramSettingsController
}) {
  return (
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
        <TelegramControlPolicySwitch
          label="Telegram Control"
          checked={controller.controlSettings?.settings.enabled ?? true}
          disabled={controller.savingControlSettings}
          onChange={(enabled) => void controller.updateControlSettings({ enabled })}
        />
        <TelegramControlPolicySwitch
          label="Telegram AI"
          checked={controller.controlSettings?.settings.ai_enabled ?? true}
          disabled={controller.savingControlSettings}
          onChange={(ai_enabled) => void controller.updateControlSettings({ ai_enabled })}
        />
        <TelegramControlPolicySwitch
          label="Voice commands"
          checked={controller.controlSettings?.settings.voice_enabled ?? false}
          disabled={controller.savingControlSettings}
          onChange={(voice_enabled) => void controller.updateControlSettings({ voice_enabled })}
        />
        <TelegramControlPolicySwitch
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
            {TELEGRAM_CONTROL_AI_MODES.map((mode) => (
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
        {' В· '}
        {controller.controlSettings?.speech.message ?? 'health not loaded'}
        {controller.controlSettings?.speech.ffmpeg_available === false ? ' В· ffmpeg missing' : ''}
      </div>
    </div>
  )
}
