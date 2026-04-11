import { Send, ShieldCheck } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  Field,
  SectionTitle,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
import { useTelegramSettingsController } from './telegramSettingsController'

export function TelegramSettingsTab() {
  const {
    token,
    setToken,
    showToken,
    setShowToken,
    saving,
    saved,
    error,
    personalReady,
    fallbackReady,
    deliveryReady,
    handleSave,
  } = useTelegramSettingsController()

  return (
    <div className="space-y-5">
      <SettingsHero
        eyebrow="Notifications"
        title="Telegram delivery"
        description="Configure a personal bot token for notification delivery. Chat ID and event routing remain in the notifications panel."
        aside={
          <>
            <StatusPill
              active={deliveryReady}
              activeLabel="Delivery ready"
              inactiveLabel="Delivery offline"
            />
            <StatusPill
              active={personalReady}
              activeLabel="Personal bot"
              inactiveLabel="No personal bot"
            />
          </>
        }
      />

      <SettingsCard className="bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.26),hsl(var(--surface)/0.9))]">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck size={15} className="text-primary" />
              Personal bot
            </div>
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              Use your own BotFather token for private delivery and independent Telegram routing.
            </div>
            <div className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {personalReady ? 'Configured' : 'Not configured'}
            </div>
          </div>

          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Send size={15} className="text-primary" />
              Workspace fallback
            </div>
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              If no personal token is set, Pine can still use the workspace default bot when the
              server provides one.
            </div>
            <div className="mt-3 text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              {fallbackReady ? 'Available' : 'Unavailable'}
            </div>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard className="bg-[hsl(var(--surface-soft)/0.18)]">
        <SectionTitle>Bot Token</SectionTitle>
        <div className="space-y-4">
          <Field label="Telegram bot token">
            <div className="relative">
              <Send
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/60"
              />
              <Input
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(event) => setToken(event.target.value)}
                placeholder="123456789:AA..."
                className="py-2.5 pl-9 pr-24 font-mono placeholder:font-sans"
              />
              <Button
                type="button"
                variant="subtle"
                size="xs"
                onClick={() => setShowToken((current) => !current)}
                className="absolute right-2 top-1/2 min-w-[66px] -translate-y-1/2 justify-center rounded-[10px] px-3"
              >
                {showToken ? 'Hide' : 'Show'}
              </Button>
            </div>
            <div className="text-xs leading-5 text-muted-foreground">
              Create a bot in BotFather, paste the token here, then configure `chat_id` inside the
              notifications panel.
            </div>
          </Field>

          {error ? (
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}
        </div>

        <SettingsActionBar note="Empty value removes the personal token and falls back to the workspace bot when one is available.">
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            variant="primary"
            size="md"
            className="min-w-[144px] justify-center"
          >
            {saving ? 'Saving...' : saved ? 'Saved' : 'Save token'}
          </Button>
        </SettingsActionBar>
      </SettingsCard>
    </div>
  )
}
