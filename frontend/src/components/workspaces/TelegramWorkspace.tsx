import { Send, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { useNotificationsStore } from '../../store/notificationsStore'
import DeliveryMonitorPanel from '../notifications/DeliveryMonitorPanel'
import NotificationDeliveryFooter from '../notifications/NotificationDeliveryFooter'
import { defaultDraft, telegramSourceLabel } from '../notifications/notificationSettings'
import type { SettingsDraft } from '../notifications/notificationTypes'
import { TelegramSettingsTab } from '../settings/modalTabs'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Switch from '../ui/Switch'

export default function TelegramWorkspace() {
  const { t } = useI18n()
  const {
    settings,
    isSavingSettings,
    isTestingTelegram,
    error,
    clearError,
    saveSettings,
    sendTestTelegram,
  } = useNotificationsStore(
    (state) => ({
      settings: state.settings,
      isSavingSettings: state.isSavingSettings,
      isTestingTelegram: state.isTestingTelegram,
      error: state.error,
      clearError: state.clearError,
      saveSettings: state.saveSettings,
      sendTestTelegram: state.sendTestTelegram,
    }),
    shallow,
  )
  const [draft, setDraft] = useState<SettingsDraft>(() => defaultDraft(settings))
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    setDraft(defaultDraft(settings))
  }, [settings])

  const telegramReady = Boolean(
    settings?.channels?.telegram_available &&
      draft.channels.telegram_enabled &&
      draft.channels.telegram_chat_id.trim().length > 0,
  )
  const enabledEventCount = useMemo(() => Object.values(draft.events).filter(Boolean).length, [draft.events])
  const enabledGroupCount = useMemo(() => Object.values(draft.groups).filter(Boolean).length, [draft.groups])

  const handleSave = async () => {
    setFeedback(null)
    const saved = await saveSettings({
      channels: {
        in_app_enabled: draft.channels.in_app_enabled,
        telegram_enabled: draft.channels.telegram_enabled,
        telegram_chat_id: draft.channels.telegram_chat_id.trim() || null,
      },
      groups: { ...draft.groups },
      events: { ...draft.events },
    })
    if (saved) setFeedback(t('notifications.settingsSaved'))
  }

  const handleSendTest = async () => {
    setFeedback(null)
    const delivered = await sendTestTelegram()
    if (delivered) setFeedback(t('notifications.testSent'))
  }

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[minmax(420px,0.92fr)_minmax(0,1.08fr)]">
        <section className="min-h-0 overflow-y-auto">
          <TelegramSettingsTab />
        </section>

        <section className="min-h-0 overflow-y-auto">
          <div className="space-y-4">
            <div className="shell-panel rounded-lg p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <ShieldCheck size={16} className="text-primary" />
                    {t('workspace.telegram.routingTitle')}
                  </div>
                  <div className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
                    {t('workspace.telegram.routingCopy')}
                  </div>
                </div>
                <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {telegramSourceLabel(t, settings?.channels?.telegram_source)}
                </div>
              </div>
            </div>

            {error ? (
              <div className="rounded-[16px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-destructive">
                <div className="flex items-start justify-between gap-3">
                  <span>{error}</span>
                  <button
                    type="button"
                    onClick={clearError}
                    className="rounded-full border border-[hsl(var(--tv-red)/0.35)] px-2.5 py-1 text-[11px] text-destructive transition hover:bg-[hsl(var(--tv-red)/0.18)]"
                  >
                    {t('common.close')}
                  </button>
                </div>
              </div>
            ) : null}

            {feedback ? (
              <div className="rounded-[16px] border border-primary/20 bg-primary/10 px-4 py-3 text-sm text-primary">
                {feedback}
              </div>
            ) : null}

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">Telegram</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t('notifications.telegramCopy')}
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
            </section>

            <section className="rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">{t('notifications.telegramRouting')}</div>
                  <div className="mt-1 text-xs leading-5 text-muted-foreground">
                    {t('notifications.telegramRoutingCopy')}
                  </div>
                </div>
                <div className="inline-flex items-center rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  {telegramSourceLabel(t, settings?.channels?.telegram_source)}
                </div>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-foreground">{t('notifications.chatId')}</label>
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
                    {t('notifications.chatIdHelp')}
                  </div>
                </div>

                {!settings?.channels?.telegram_available ? (
                  <div className="rounded-[14px] border border-amber-400/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">
                    {t('notifications.telegramUnavailable')}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void handleSendTest()} disabled={!telegramReady || isTestingTelegram}>
                    <Send size={14} />
                    {isTestingTelegram ? t('notifications.sending') : t('notifications.sendTest')}
                  </Button>
                </div>
              </div>
            </section>

            <DeliveryMonitorPanel />
            <NotificationDeliveryFooter
              enabledEventCount={enabledEventCount}
              enabledGroupCount={enabledGroupCount}
              isSavingSettings={isSavingSettings}
              onSave={() => void handleSave()}
            />
          </div>
        </section>
      </div>
    </main>
  )
}
