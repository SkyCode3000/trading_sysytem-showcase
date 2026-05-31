import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  ExternalLink,
  KeyRound,
  Send,
  Unlink,
} from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { Field, SettingsCard } from '../SettingsModalLayout'
import type { TelegramSettingsController } from './telegramSettingsController'

type TelegramBotMode = 'workspace_default' | 'personal_bot'

type TelegramConnectPanelProps = {
  canManageTelegram?: boolean
  controller: TelegramSettingsController
}

const STRATIX_WORKSPACE_BOT = '@Stratix_general_bot'
const STRATIX_WORKSPACE_BOT_URL = 'https://t.me/Stratix_general_bot'

export default function TelegramConnectPanel({
  canManageTelegram = true,
  controller,
}: TelegramConnectPanelProps) {
  const { t } = useI18n()
  const [copiedCode, setCopiedCode] = useState(false)
  const {
    token,
    setToken,
    botMode,
    showToken,
    setShowToken,
    saving,
    testingBot,
    linkingBot,
    unlinkingBot,
    error,
    botTestMessage,
    botLinkUrl,
    botLinkCode,
    linkedChatId,
    linkedBotLabel,
    personalReady,
    fallbackReady,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
    handleUnlinkBot,
  } = controller

  const activeCodeMode: TelegramBotMode =
    botMode === 'personal_bot' ? 'personal_bot' : 'workspace_default'
  const workspaceCode = activeCodeMode === 'workspace_default' ? botLinkCode : null
  const personalCode = activeCodeMode === 'personal_bot' ? botLinkCode : null
  const workspaceBotUrl = workspaceCode
    ? botLinkUrl ?? STRATIX_WORKSPACE_BOT_URL
    : STRATIX_WORKSPACE_BOT_URL
  const personalBotUrl = personalCode ? botLinkUrl ?? '#' : '#'
  const canUseWorkspaceBot = canManageTelegram && fallbackReady
  const canPrepareWorkspace = canUseWorkspaceBot && !saving && !linkingBot
  const canConfirmWorkspace = canUseWorkspaceBot && Boolean(workspaceCode) && !saving && !linkingBot
  const canUsePersonalBot = canManageTelegram && (personalReady || token.trim().length > 0)
  const canPreparePersonal =
    canUsePersonalBot && !saving && !linkingBot
  const canConfirmPersonal = canManageTelegram && Boolean(personalCode) && !saving && !linkingBot
  const connectedBotLabel = linkedBotLabel ?? STRATIX_WORKSPACE_BOT

  const handleCopyCode = async () => {
    if (!botLinkCode || typeof navigator === 'undefined' || !navigator.clipboard) return
    await navigator.clipboard.writeText(botLinkCode)
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1600)
  }

  return (
    <SettingsCard className="overflow-hidden bg-[hsl(var(--surface-soft)/0.16)] p-0">
      <div className="border-b border-border/55 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              {linkedChatId ? (
                <CheckCircle2 size={17} className="text-[hsl(var(--tv-green))]" />
              ) : (
                <Send size={17} className="text-primary" />
              )}
              {linkedChatId
                ? t('settings.telegram.connect.connectedTitle')
                : t('settings.telegram.connect.simpleTitle')}
            </div>
            <div className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              {linkedChatId
                ? t('settings.telegram.connect.connectedCopy', {
                    bot: connectedBotLabel,
                    chatId: linkedChatId,
                  })
                : t('settings.telegram.connect.simpleCopy', { bot: STRATIX_WORKSPACE_BOT })}
            </div>
          </div>
          {linkedChatId && canManageTelegram ? (
            <Button
              type="button"
              onClick={() => void handleUnlinkBot()}
              disabled={unlinkingBot || linkingBot || saving}
              variant="danger"
              size="sm"
              className="justify-center"
            >
              <Unlink size={14} />
              {unlinkingBot
                ? t('settings.telegram.connect.unlinking')
                : t('settings.telegram.connect.unlinkChat')}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 px-4 py-4 sm:px-5">
        {!fallbackReady ? (
          <div className="flex gap-2 rounded-[12px] border border-[hsl(var(--tv-amber)/0.3)] bg-[hsl(var(--tv-amber)/0.08)] px-3 py-2 text-xs leading-5 text-foreground">
            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-[hsl(var(--tv-amber))]" />
            <span>{t('settings.telegram.connect.workspaceUnavailable')}</span>
          </div>
        ) : null}

        {!linkedChatId ? (
          <>
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {t('settings.telegram.connect.codeTitle')}
                </div>
                <div className="flex min-h-[76px] items-center rounded-[14px] border border-dashed border-border/70 bg-background/20 px-3 py-3">
                  {workspaceCode ? (
                    <span className="w-full break-all text-center font-mono text-2xl font-semibold text-foreground">
                      {workspaceCode}
                    </span>
                  ) : (
                    <span className="w-full text-center text-xs leading-5 text-muted-foreground">
                      {t('settings.telegram.connect.codePlaceholder')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 md:max-w-[420px] md:justify-end">
                <Button
                  type="button"
                  onClick={() => void handlePrepareBotLink('workspace_default')}
                  disabled={!canPrepareWorkspace}
                  variant="primary"
                  size="md"
                  className="min-w-[132px] justify-center"
                >
                  {linkingBot
                    ? t('settings.telegram.preparing')
                    : workspaceCode
                      ? t('settings.telegram.connect.refreshCode')
                      : t('settings.telegram.connect.getCode')}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={!workspaceCode}
                  onClick={() => void handleCopyCode()}
                  className="justify-center"
                >
                  <Clipboard size={15} />
                  {copiedCode
                    ? t('settings.telegram.connect.copied')
                    : t('settings.telegram.connect.copyCode')}
                </Button>
                <a
                  className={cn(
                    'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-5 py-2.5 text-sm font-medium leading-none text-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.84)]',
                    !workspaceCode && 'pointer-events-none opacity-50',
                  )}
                  href={workspaceBotUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} />
                  {t('settings.telegram.connect.openBot')}
                </a>
                <Button
                  type="button"
                  onClick={() => void handleCompleteBotLink('workspace_default')}
                  disabled={!canConfirmWorkspace}
                  variant="secondary"
                  size="md"
                  className="min-w-[132px] justify-center"
                >
                  {linkingBot ? t('settings.telegram.linking') : t('settings.telegram.connect.sentCode')}
                </Button>
              </div>
            </div>

            <div className="text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.connect.sendCodeHint', { bot: STRATIX_WORKSPACE_BOT })}
            </div>
          </>
        ) : null}

        {error ? (
          <p className="rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </p>
        ) : null}

        {botTestMessage ? (
          <p className="rounded-[12px] border border-primary/20 bg-primary/10 px-3 py-2 text-xs text-primary">
            {botTestMessage}
          </p>
        ) : null}
      </div>

      {canManageTelegram ? (
        <details className="group border-t border-border/55 px-4 py-3 sm:px-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
            <span className="flex min-w-0 items-center gap-2">
              <KeyRound size={15} className="text-muted-foreground" />
              {t('settings.telegram.connect.ownBotSummary')}
            </span>
            <ChevronDown
              size={16}
              className="text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>

          <div className="mt-4 space-y-4">
            <p className="text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.connect.ownBotCopy')}
            </p>

            <Field label={t('settings.telegram.tokenField')}>
              <div className="relative">
                <Input
                  type={showToken ? 'text' : 'password'}
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="123456789:AA..."
                  className="py-2.5 pr-24 font-mono placeholder:font-sans"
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
            </Field>

            {personalCode ? (
              <div className="rounded-[12px] border border-border/60 bg-background/20 px-3 py-2 font-mono text-sm font-semibold text-foreground">
                {personalCode}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => void handleTestBot('personal_bot')}
                disabled={testingBot || saving || !canUsePersonalBot}
                variant="secondary"
                size="sm"
                className="justify-center"
              >
                {testingBot ? t('settings.telegram.testing') : t('settings.telegram.connect.checkBot')}
              </Button>
              <Button
                type="button"
                onClick={() => void handlePrepareBotLink('personal_bot')}
                disabled={!canPreparePersonal}
                variant="primary"
                size="sm"
                className="justify-center"
              >
                {linkingBot
                  ? t('settings.telegram.preparing')
                  : t('settings.telegram.connect.getPersonalCode')}
              </Button>
              <Button
                type="button"
                onClick={() => void handleCopyCode()}
                disabled={!personalCode}
                variant="secondary"
                size="sm"
                className="justify-center"
              >
                <Clipboard size={14} />
                {copiedCode
                  ? t('settings.telegram.connect.copied')
                  : t('settings.telegram.connect.copyCode')}
              </Button>
              <a
                className={cn(
                  'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 py-2 text-xs font-medium leading-none text-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.84)]',
                  !personalCode && 'pointer-events-none opacity-50',
                )}
                href={personalBotUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                {t('settings.telegram.connect.openBot')}
              </a>
              <Button
                type="button"
                onClick={() => void handleCompleteBotLink('personal_bot')}
                disabled={!canConfirmPersonal}
                variant="secondary"
                size="sm"
                className="justify-center"
              >
                {linkingBot ? t('settings.telegram.linking') : t('settings.telegram.connect.sentCode')}
              </Button>
            </div>
          </div>
        </details>
      ) : null}
    </SettingsCard>
  )
}
