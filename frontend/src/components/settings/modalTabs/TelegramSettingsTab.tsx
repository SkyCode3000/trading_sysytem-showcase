import { Send, ShieldCheck } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  Field,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
import TelegramControlPanel from './TelegramControlPanel'
import TelegramTemplateStudio from './TelegramTemplateStudio'
import { useTelegramSettingsController } from './telegramSettingsController'

export function TelegramSettingsTab({ showTemplates = true }: { showTemplates?: boolean }) {
  const { t } = useI18n()
  const {
    token,
    setToken,
    showToken,
    setShowToken,
    saving,
    testingBot,
    linkingBot,
    saved,
    error,
    botTestMessage,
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
    personalReady,
    fallbackReady,
    deliveryReady,
    canTestBot,
    canPreviewAi,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
    handlePreviewTelegramAi,
  } = useTelegramSettingsController()

  return (
    <div className="space-y-4 pb-8">
      <SettingsHero
        className="p-4"
        eyebrow={t('settings.telegram.eyebrow')}
        title={t('settings.telegram.title')}
        description={t('settings.telegram.description')}
        aside={
          <>
            <StatusPill
              active={deliveryReady}
              activeLabel={t('settings.telegram.deliveryReady')}
              inactiveLabel={t('settings.telegram.deliveryOffline')}
            />
            <StatusPill
              active={personalReady}
              activeLabel={t('settings.telegram.personalBot')}
              inactiveLabel={t('settings.telegram.noPersonalBot')}
            />
          </>
        }
      />

      <SettingsCard className="overflow-hidden bg-[hsl(var(--surface-soft)/0.18)] p-0">
        <div className="border-b border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ShieldCheck size={15} className="text-primary" />
                {t('settings.telegram.botToken')}
              </div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">
                {t('settings.telegram.personalBotCopy')}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <StatusPill
                active={personalReady}
                activeLabel={t('settings.telegram.configured')}
                inactiveLabel={t('settings.telegram.notConfigured')}
              />
              <StatusPill
                active={fallbackReady}
                activeLabel={t('settings.telegram.available')}
                inactiveLabel={t('settings.telegram.unavailable')}
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 px-4 py-4">
          <Field label={t('settings.telegram.tokenField')}>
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
                {showToken ? t('common.hide') : t('common.show')}
              </Button>
            </div>
            <div className="text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.tokenHelp')}
            </div>
          </Field>

          {error ? (
            <p className="rounded-[14px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
              {error}
            </p>
          ) : null}

          {botTestMessage ? (
            <p className="rounded-[14px] border border-primary/20 bg-primary/10 px-3 py-2 text-xs text-primary">
              {botTestMessage}
            </p>
          ) : null}

          {botLinkCode ? (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-3 py-2 text-xs leading-5 text-muted-foreground">
              <div>
                Open the bot link, press Start, then click Link chat. Code: <span className="font-mono text-foreground">{botLinkCode}</span>
              </div>
              {botLinkUrl ? (
                <a className="mt-1 inline-flex text-primary hover:underline" href={botLinkUrl} target="_blank" rel="noreferrer">
                  {botLinkUrl}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        <SettingsActionBar note={t('settings.telegram.note')} className="m-4 mt-0">
          <Button
            type="button"
            onClick={() => void handlePrepareBotLink()}
            disabled={linkingBot || saving || !canTestBot}
            variant="secondary"
            size="md"
            className="min-w-[128px] justify-center"
          >
            {linkingBot ? 'Preparing...' : 'Connect bot'}
          </Button>
          <Button
            type="button"
            onClick={() => void handleCompleteBotLink()}
            disabled={linkingBot || saving || !canTestBot}
            variant="secondary"
            size="md"
            className="min-w-[112px] justify-center"
          >
            {linkingBot ? 'Linking...' : 'Link chat'}
          </Button>
          <Button
            type="button"
            onClick={() => void handleTestBot()}
            disabled={testingBot || saving || !canTestBot}
            variant="secondary"
            size="md"
            className="min-w-[124px] justify-center"
          >
            <Send size={14} />
            {testingBot ? 'Testing...' : 'Test bot'}
          </Button>
          <Button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            variant="primary"
            size="md"
            className="min-w-[144px] justify-center"
          >
            {saving ? t('common.saving') : saved ? t('common.saved') : t('common.saveToken')}
          </Button>
        </SettingsActionBar>
      </SettingsCard>

      <TelegramControlPanel
        deliveryReady={deliveryReady}
        personalReady={personalReady}
        fallbackReady={fallbackReady}
        canTestBot={canTestBot}
        linkingBot={linkingBot}
        botLinkUrl={botLinkUrl}
        botLinkCode={botLinkCode}
        botLinkSessionId={botLinkSessionId}
        botLinkExpiresAt={botLinkExpiresAt}
        linkedChatId={linkedChatId}
        linkedBotLabel={linkedBotLabel}
        aiPreviewText={aiPreviewText}
        setAiPreviewText={setAiPreviewText}
        previewingAi={previewingAi}
        aiPreview={aiPreview}
        aiPreviewError={aiPreviewError}
        canPreviewAi={canPreviewAi}
        handlePrepareBotLink={handlePrepareBotLink}
        handleCompleteBotLink={handleCompleteBotLink}
        handlePreviewTelegramAi={handlePreviewTelegramAi}
      />

      {showTemplates ? <TelegramTemplateStudio /> : null}
    </div>
  )
}
