import { ExternalLink, Send } from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'
import type { NotificationSettingsResponse } from '../../lib/api'
import type { SettingsTab } from '../SettingsModal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Switch from '../ui/Switch'
import { telegramSourceLabel } from './notificationSettings'
import type { SettingsDraft } from './notificationTypes'

type NotificationChannelsSectionProps = {
  draft: SettingsDraft
  setDraft: Dispatch<SetStateAction<SettingsDraft>>
  settings: NotificationSettingsResponse | null
  telegramReady: boolean
  isTestingTelegram: boolean
  onOpenSettings?: (tab: SettingsTab) => void
  onSendTest: () => void
}

export default function NotificationChannelsSection({
  draft,
  setDraft,
  settings,
  telegramReady,
  isTestingTelegram,
  onOpenSettings,
  onSendTest,
}: NotificationChannelsSectionProps) {
  return (
    <>
      <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
        <div className="text-sm font-semibold text-foreground">Channels</div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-foreground">In-app inbox</div>
                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                  Saves notifications in Pine and updates the bell unread badge.
                </div>
              </div>
              <Switch
                checked={draft.channels.in_app_enabled}
                onChange={(checked) =>
                  setDraft((current) => ({
                    ...current,
                    channels: { ...current.channels, in_app_enabled: checked },
                  }))
                }
              />
            </div>
          </div>

          <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.22)] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-foreground">Telegram</div>
                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                  Sends alerts outside the app using your personal bot or workspace fallback.
                </div>
              </div>
              <Switch
                checked={draft.channels.telegram_enabled}
                onChange={(checked) =>
                  setDraft((current) => ({
                    ...current,
                    channels: { ...current.channels, telegram_enabled: checked },
                  }))
                }
              />
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-foreground">Telegram routing</div>
            <div className="mt-1 text-xs leading-5 text-muted-foreground">
              Bot token is configured in general settings. This panel only decides where messages should be delivered.
            </div>
          </div>
          <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {telegramSourceLabel(settings?.channels?.telegram_source)}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-foreground">Chat ID</label>
            <Input
              value={draft.channels.telegram_chat_id}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  channels: {
                    ...current.channels,
                    telegram_chat_id: event.target.value,
                  },
                }))
              }
              placeholder="e.g. 123456789"
              disabled={!settings?.channels?.telegram_available}
            />
            <div className="mt-2 text-xs leading-5 text-muted-foreground">
              Enter the user or channel chat ID that should receive notifications.
            </div>
          </div>

          {!settings?.channels?.telegram_available ? (
            <div className="rounded-[14px] border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
              Open Telegram settings to configure a bot token, or ask for a workspace default bot on the backend.
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {onOpenSettings ? (
              <Button variant="secondary" size="sm" onClick={() => onOpenSettings('telegram')}>
                <ExternalLink size={14} />
                Open Telegram settings
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" onClick={onSendTest} disabled={!telegramReady || isTestingTelegram}>
              <Send size={14} />
              {isTestingTelegram ? 'Sending...' : 'Send test'}
            </Button>
          </div>
        </div>
      </section>
    </>
  )
}
