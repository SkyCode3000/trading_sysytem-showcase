import {
  Bot,
  CheckCircle2,
  Clipboard,
  ExternalLink,
  KeyRound,
  Link2,
  MessageCircle,
  Send,
  ShieldCheck,
  Smartphone,
  Unlink,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  Field,
  SettingsActionBar,
  SettingsCard,
  SettingsHero,
  StatusPill,
} from '../SettingsModalLayout'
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
    setBotMode,
    showToken,
    setShowToken,
    saving,
    testingBot,
    linkingBot,
    unlinkingBot,
    saved,
    error,
    botTestMessage,
    botLinkUrl,
    botLinkCode,
    linkedChatId,
    linkedBotLabel,
    personalReady,
    fallbackReady,
    effectiveBotSource,
    deliveryReady,
    canTestBot,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
    handleUnlinkBot,
  } = controller

  const selectedBotMode: TelegramBotMode =
    botMode === 'personal_bot'
      ? 'personal_bot'
      : botMode === 'workspace_default'
        ? 'workspace_default'
        : effectiveBotSource === 'personal_bot'
          ? 'personal_bot'
          : 'workspace_default'
  const botLabel =
    linkedBotLabel ?? (selectedBotMode === 'workspace_default' ? STRATIX_WORKSPACE_BOT : t('settings.telegram.personalBot'))
  const sourceReady =
    selectedBotMode === 'workspace_default'
      ? fallbackReady
      : personalReady || token.trim().length > 0
  const canRunSetup = canManageTelegram && canTestBot && !saving && !linkingBot
  const botUrl = botLinkUrl ?? STRATIX_WORKSPACE_BOT_URL

  const steps = useMemo(
    () => [
      {
        done: sourceReady,
        title: t('settings.telegram.connect.stepSource'),
        copy:
          selectedBotMode === 'workspace_default'
            ? t('settings.telegram.connect.stepSourceWorkspace')
            : t('settings.telegram.connect.stepSourcePersonal'),
      },
      {
        done: Boolean(botLinkCode),
        title: t('settings.telegram.connect.stepSendCode'),
        copy: botLinkCode
          ? t('settings.telegram.connect.stepSendCodeReady', { bot: botLabel })
          : t('settings.telegram.connect.stepSendCodePending'),
      },
      {
        done: Boolean(linkedChatId),
        title: t('settings.telegram.connect.stepConfirm'),
        copy: linkedChatId
          ? t('settings.telegram.connect.stepConfirmReady', { chatId: linkedChatId })
          : t('settings.telegram.connect.stepConfirmPending'),
      },
    ],
    [botLabel, botLinkCode, linkedChatId, selectedBotMode, sourceReady, t],
  )

  const handleCopyCode = async () => {
    if (!botLinkCode || typeof navigator === 'undefined' || !navigator.clipboard) return
    await navigator.clipboard.writeText(botLinkCode)
    setCopiedCode(true)
    window.setTimeout(() => setCopiedCode(false), 1600)
  }

  return (
    <div className="space-y-4">
      <SettingsHero
        className="p-4"
        eyebrow={t('settings.telegram.eyebrow')}
        title={t('settings.telegram.connect.title')}
        description={t('settings.telegram.connect.copy')}
        aside={
          <>
            <StatusPill
              active={deliveryReady}
              activeLabel={t('settings.telegram.deliveryReady')}
              inactiveLabel={t('settings.telegram.deliveryOffline')}
            />
            <StatusPill
              active={effectiveBotSource !== 'not_configured'}
              activeLabel={
                effectiveBotSource === 'personal_bot'
                  ? t('settings.telegram.personalBot')
                  : t('settings.telegram.workspaceFallback')
              }
              inactiveLabel={t('settings.telegram.unavailable')}
            />
          </>
        }
      />

      <SettingsCard className="overflow-hidden bg-[hsl(var(--surface-soft)/0.16)] p-0">
        <div className="border-b border-border/55 px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <ShieldCheck size={15} className="text-primary" />
                {t('settings.telegram.connect.selectSource')}
              </div>
              <div className="mt-1 text-xs leading-5 text-muted-foreground">
                {t('settings.telegram.connect.sourceSavedOnCode')}
              </div>
            </div>
            <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
              {t('settings.telegram.connect.quickStart')}
            </span>
          </div>
        </div>

        <div className="space-y-4 px-4 py-4">
          {canManageTelegram ? (
            <div className="grid gap-3 lg:grid-cols-2">
              <BotSourceOption
                active={selectedBotMode === 'workspace_default'}
                badge={t('settings.telegram.connect.recommended')}
                disabled={!fallbackReady}
                icon={Bot}
                title={t('settings.telegram.workspaceModeTitle')}
                copy={t('settings.telegram.workspaceModeCopy')}
                meta={fallbackReady ? STRATIX_WORKSPACE_BOT : t('settings.telegram.adminTokenRequired')}
                onClick={() => setBotMode('workspace_default')}
              />
              <BotSourceOption
                active={selectedBotMode === 'personal_bot'}
                badge={t('settings.telegram.connect.private')}
                icon={KeyRound}
                title={t('settings.telegram.personalModeTitle')}
                copy={t('settings.telegram.personalModeCopy')}
                meta={personalReady ? t('settings.telegram.configured') : t('settings.telegram.tokenRequired')}
                onClick={() => setBotMode('personal_bot')}
              />
            </div>
          ) : (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2 text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.connect.adminManaged')}
            </div>
          )}

          {selectedBotMode === 'personal_bot' && canManageTelegram ? (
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
          ) : null}

          <div className="grid gap-3 xl:grid-cols-[minmax(260px,0.86fr)_minmax(0,1.14fr)]">
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Link2 size={15} className="text-primary" />
                {t('settings.telegram.connect.codeTitle')}
              </div>
              <div className="mt-3 flex min-h-[72px] items-center justify-center rounded-lg border border-dashed border-border/70 bg-background/20 px-3 text-center">
                {botLinkCode ? (
                  <span className="break-all font-mono text-lg font-semibold text-foreground">
                    {botLinkCode}
                  </span>
                ) : (
                  <span className="text-xs leading-5 text-muted-foreground">
                    {t('settings.telegram.connect.codePlaceholder')}
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!botLinkCode}
                  onClick={() => void handleCopyCode()}
                >
                  <Clipboard size={14} />
                  {copiedCode ? t('settings.telegram.connect.copied') : t('settings.telegram.connect.copyCode')}
                </Button>
                <a
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 py-2 text-xs font-medium leading-none text-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.84)]',
                    !botLinkCode && 'pointer-events-none opacity-50',
                  )}
                  href={botUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={14} />
                  {t('settings.telegram.connect.openBot')}
                </a>
              </div>
            </div>

            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
              <div className="space-y-3">
                {steps.map((step, index) => (
                  <SetupStep
                    key={step.title}
                    copy={step.copy}
                    done={step.done}
                    number={index + 1}
                    title={step.title}
                  />
                ))}
              </div>
            </div>
          </div>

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
        </div>

        {canManageTelegram ? (
          <SettingsActionBar note={t('settings.telegram.note')} className="m-4 mt-0">
            <Button
              type="button"
              onClick={() => void handleTestBot(selectedBotMode)}
              disabled={testingBot || saving || !canTestBot}
              variant="secondary"
              size="md"
              className="min-w-[118px] justify-center"
            >
              <Send size={14} />
              {testingBot ? t('settings.telegram.testing') : t('settings.telegram.connect.checkBot')}
            </Button>
            <Button
              type="button"
              onClick={() => void handlePrepareBotLink(selectedBotMode)}
              disabled={!canRunSetup}
              variant="primary"
              size="md"
              className="min-w-[136px] justify-center"
            >
              {linkingBot ? t('settings.telegram.preparing') : t('settings.telegram.connect.getCode')}
            </Button>
            <Button
              type="button"
              onClick={() => void handleCompleteBotLink(selectedBotMode)}
              disabled={linkingBot || saving || !botLinkCode}
              variant="secondary"
              size="md"
              className="min-w-[136px] justify-center"
            >
              {linkingBot ? t('settings.telegram.linking') : t('settings.telegram.connect.sentCode')}
            </Button>
            {linkedChatId ? (
              <Button
                type="button"
                onClick={() => void handleUnlinkBot()}
                disabled={unlinkingBot || linkingBot || saving}
                variant="danger"
                size="md"
                className="min-w-[118px] justify-center"
              >
                <Unlink size={14} />
                {unlinkingBot ? t('settings.telegram.connect.unlinking') : t('settings.telegram.connect.unlinkChat')}
              </Button>
            ) : null}
            <Button
              type="button"
              onClick={() => void handleSave(selectedBotMode)}
              disabled={saving}
              variant="subtle"
              size="md"
              className="min-w-[112px] justify-center"
            >
              {saving ? t('common.saving') : saved ? t('common.saved') : t('common.saveToken')}
            </Button>
          </SettingsActionBar>
        ) : null}
      </SettingsCard>

      <SettingsCard className="bg-[hsl(var(--surface-soft)/0.12)] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageCircle size={15} className="text-primary" />
          {t('settings.telegram.connect.commonSettingsTitle')}
        </div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">
          {t('settings.telegram.connect.commonSettingsCopy')}
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <CommonSetting icon={Send} label={t('settings.telegram.connect.signalDelivery')} />
          <CommonSetting icon={Smartphone} label={t('settings.telegram.connect.mobileControl')} />
          <CommonSetting icon={MessageCircle} label={t('settings.telegram.connect.templates')} />
        </div>
      </SettingsCard>
    </div>
  )
}

function BotSourceOption({
  active,
  badge,
  copy,
  disabled = false,
  icon: Icon,
  meta,
  onClick,
  title,
}: {
  active: boolean
  badge: string
  copy: string
  disabled?: boolean
  icon: LucideIcon
  meta: string
  onClick: () => void
  title: string
}) {
  return (
    <button
      type="button"
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'min-h-[136px] rounded-[14px] border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60',
        active
          ? 'border-primary/35 bg-primary/10 text-foreground'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.14)] text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.24)]',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
          <Icon size={16} className={active ? 'text-primary' : 'text-muted-foreground'} />
          <span className="min-w-0">{title}</span>
        </div>
        <span className="rounded-full border border-border/60 bg-background/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]">
          {badge}
        </span>
      </div>
      <div className="mt-2 text-xs leading-5">{copy}</div>
      <div className="mt-3 inline-flex rounded-full border border-border/60 bg-background/20 px-2.5 py-1 text-[11px] font-semibold text-foreground">
        {meta}
      </div>
    </button>
  )
}

function SetupStep({
  copy,
  done,
  number,
  title,
}: {
  copy: string
  done: boolean
  number: number
  title: string
}) {
  return (
    <div className="flex gap-3">
      <div
        className={cn(
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold',
          done
            ? 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
            : 'border-border/70 bg-[hsl(var(--surface-soft)/0.32)] text-muted-foreground',
        )}
      >
        {done ? <CheckCircle2 size={14} /> : number}
      </div>
      <div className="min-w-0">
        <div className="text-sm font-semibold text-foreground">{title}</div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">{copy}</div>
      </div>
    </div>
  )
}

function CommonSetting({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2 text-xs font-semibold text-foreground">
      <Icon size={14} className="text-primary" />
      {label}
    </div>
  )
}
