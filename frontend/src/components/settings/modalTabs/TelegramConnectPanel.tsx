import {
  AlertTriangle,
  BellRing,
  Bot,
  CheckCircle2,
  ChevronDown,
  Clipboard,
  ExternalLink,
  KeyRound,
  LineChart,
  MessageSquareText,
  Send,
  Unlink,
  type LucideIcon,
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
  const personalBotUrl = personalCode ? botLinkUrl ?? '#' : '#'
  const canUseWorkspaceBot = canManageTelegram && fallbackReady
  const canPrepareWorkspace = canUseWorkspaceBot && !saving && !linkingBot
  const canConfirmWorkspace = canUseWorkspaceBot && Boolean(workspaceCode) && !saving && !linkingBot
  const canUsePersonalBot = canManageTelegram && (personalReady || token.trim().length > 0)
  const canPreparePersonal =
    canUsePersonalBot && !saving && !linkingBot
  const canConfirmPersonal = canManageTelegram && Boolean(personalCode) && !saving && !linkingBot
  const connectedBotLabel = linkedBotLabel ?? STRATIX_WORKSPACE_BOT
  const visibleWorkspaceCode = workspaceCode
  const visibleBotUrl = visibleWorkspaceCode
    ? botLinkUrl ?? STRATIX_WORKSPACE_BOT_URL
    : STRATIX_WORKSPACE_BOT_URL

  const handleCopyCode = async () => {
    if (!botLinkCode || typeof navigator === 'undefined' || !navigator.clipboard) return
    await navigator.clipboard.writeText(botLinkCode)
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1600)
  }

  const examples = [
    {
      icon: BellRing,
      title: t('settings.telegram.connect.exampleSignalTitle'),
      body: t('settings.telegram.connect.exampleSignalBody'),
      actions: [
        t('settings.telegram.connect.exampleSignalActionChart'),
        t('settings.telegram.connect.exampleSignalActionBot'),
      ],
    },
    {
      icon: Bot,
      title: t('settings.telegram.connect.exampleBotTitle'),
      body: t('settings.telegram.connect.exampleBotBody'),
      actions: [
        t('settings.telegram.connect.exampleBotActionPause'),
        t('settings.telegram.connect.exampleBotActionReport'),
      ],
    },
    {
      icon: MessageSquareText,
      title: t('settings.telegram.connect.exampleAiTitle'),
      body: t('settings.telegram.connect.exampleAiBody'),
      actions: [
        t('settings.telegram.connect.exampleAiActionExplain'),
        t('settings.telegram.connect.exampleAiActionRisk'),
      ],
    },
  ]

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

        <div className="grid gap-4 lg:grid-cols-[minmax(260px,0.78fr)_minmax(280px,1fr)] lg:items-end">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              {t('settings.telegram.connect.codeTitle')}
            </div>
            <div className="flex min-h-[118px] items-center rounded-[16px] border border-primary/25 bg-[linear-gradient(135deg,hsl(var(--primary)/0.14),hsl(var(--surface-soft)/0.22))] px-4 py-4 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
              {visibleWorkspaceCode ? (
                <span className="w-full break-all text-center font-mono text-3xl font-semibold text-foreground sm:text-4xl">
                  {visibleWorkspaceCode}
                </span>
              ) : (
                <span className="w-full text-center text-sm leading-6 text-muted-foreground">
                  {t('settings.telegram.connect.codePlaceholder')}
                </span>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-[14px] border border-border/60 bg-background/20 px-3 py-3 text-sm leading-6 text-muted-foreground">
              {linkedChatId
                ? t('settings.telegram.connect.linkedHint')
                : t('settings.telegram.connect.sendCodeHint', { bot: STRATIX_WORKSPACE_BOT })}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => void handlePrepareBotLink('workspace_default')}
                disabled={!canPrepareWorkspace}
                variant="secondary"
                size="md"
                className="justify-center"
              >
                {linkingBot ? t('settings.telegram.preparing') : t('settings.telegram.connect.refreshCode')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={!visibleWorkspaceCode}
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
                  !visibleWorkspaceCode && 'pointer-events-none opacity-50',
                )}
                href={visibleBotUrl}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={15} />
                {t('settings.telegram.connect.openBot')}
              </a>
              {!linkedChatId ? (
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
              ) : null}
            </div>
          </div>
        </div>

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

      <div className="border-t border-border/55 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <LineChart size={16} className="text-primary" />
          {t('settings.telegram.connect.examplesTitle')}
        </div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">
          {t('settings.telegram.connect.examplesCopy')}
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {examples.map((example) => (
            <TelegramExampleCard key={example.title} {...example} />
          ))}
        </div>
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

function TelegramExampleCard({
  actions,
  body,
  icon: Icon,
  title,
}: {
  actions: string[]
  body: string
  icon: LucideIcon
  title: string
}) {
  return (
    <div className="rounded-[16px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
      <div className="rounded-[14px] border border-border/45 bg-[linear-gradient(180deg,#22364f,#162233)] p-3 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.08)]">
        <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2 text-xs font-semibold text-white">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[#2aabee] text-white">
            <Icon size={14} />
          </span>
          Stratix
        </div>
        <div className="rounded-[14px] rounded-tl-[4px] bg-[#263f5f] px-3 py-2 text-white shadow-[0_10px_22px_hsl(0_0%_0%/0.18)]">
          <div className="text-sm font-semibold">{title}</div>
          <div className="mt-1 whitespace-pre-line text-xs leading-5 text-white/82">{body}</div>
          <div className="mt-3 grid gap-1.5">
            {actions.map((action) => (
              <div
                key={action}
                className="rounded-[9px] border border-[#2aabee]/25 bg-[#2aabee]/18 px-2.5 py-1.5 text-center text-[11px] font-semibold text-[#8fd3ff]"
              >
                {action}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
