import {
  BellRing,
  Bot,
  ClipboardCheck,
  KeyRound,
  Link2,
  MessageSquareText,
  Repeat2,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Video,
} from 'lucide-react'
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

export function TelegramSettingsTab({
  canManageTelegram = true,
  showTemplates = true,
  showControl = true,
}: {
  canManageTelegram?: boolean
  showTemplates?: boolean
  showControl?: boolean
}) {
  const { t } = useI18n()
  const controller = useTelegramSettingsController()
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
    saved,
    error,
    botTestMessage,
    botLinkUrl,
    botLinkCode,
    personalReady,
    fallbackReady,
    effectiveBotSource,
    deliveryReady,
    canTestBot,
    demoVideoUrl,
    setDemoVideoUrl,
    saveDemoVideoUrl,
    handleSave,
    handleTestBot,
    handlePrepareBotLink,
    handleCompleteBotLink,
  } = controller
  const selectedBotMode =
    botMode === 'personal_bot'
      ? 'personal_bot'
      : botMode === 'workspace_default'
        ? 'workspace_default'
        : effectiveBotSource === 'personal_bot'
          ? 'personal_bot'
          : 'workspace_default'

  return (
    <div className="space-y-4 pb-8">
      <TelegramCapabilitiesOverview
        demoVideoUrl={demoVideoUrl}
        onDemoVideoUrlChange={setDemoVideoUrl}
        onSaveDemoVideoUrl={saveDemoVideoUrl}
      />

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
              active={effectiveBotSource !== 'not_configured'}
              activeLabel={effectiveBotSource === 'personal_bot' ? t('settings.telegram.personalBot') : t('settings.telegram.workspaceFallback')}
              inactiveLabel={t('settings.telegram.unavailable')}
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
                {t('settings.telegram.botChoiceCopy')}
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
          {canManageTelegram ? (
            <div className="grid gap-3 md:grid-cols-2">
              <BotModeCard
                active={selectedBotMode === 'workspace_default'}
                icon={Bot}
                title={t('settings.telegram.workspaceModeTitle')}
                status={fallbackReady ? t('settings.telegram.ready') : t('settings.telegram.adminTokenRequired')}
                copy={t('settings.telegram.workspaceModeCopy')}
                onClick={() => setBotMode('workspace_default')}
              />
              <BotModeCard
                active={selectedBotMode === 'personal_bot'}
                icon={KeyRound}
                title={t('settings.telegram.personalModeTitle')}
                status={personalReady ? t('settings.telegram.configured') : t('settings.telegram.tokenRequired')}
                copy={t('settings.telegram.personalModeCopy')}
                onClick={() => setBotMode('personal_bot')}
              />
            </div>
          ) : (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2 text-xs leading-5 text-muted-foreground">
              Telegram bot source is managed by an administrator for this account.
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
          ) : canManageTelegram ? (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2 text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.workspaceModeSelected')}
            </div>
          ) : null}

          {!canManageTelegram ? (
            <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2 text-xs leading-5 text-muted-foreground">
              Current source:{' '}
              {effectiveBotSource === 'personal_bot'
                ? t('settings.telegram.personalBot')
                : effectiveBotSource === 'workspace_default'
                  ? t('settings.telegram.workspaceFallback')
                  : t('settings.telegram.unavailable')}
            </div>
          ) : null}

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
                {t('settings.telegram.linkInstructions')}{' '}
                <span className="font-mono text-foreground">{botLinkCode}</span>
              </div>
              {botLinkUrl ? (
                <a className="mt-1 inline-flex text-primary hover:underline" href={botLinkUrl} target="_blank" rel="noreferrer">
                  {botLinkUrl}
                </a>
              ) : null}
            </div>
          ) : null}
        </div>

        {canManageTelegram ? (
          <SettingsActionBar note={t('settings.telegram.note')} className="m-4 mt-0">
            <Button
              type="button"
              onClick={() => void handlePrepareBotLink()}
              disabled={linkingBot || saving || !canTestBot}
              variant="secondary"
              size="md"
              className="min-w-[128px] justify-center"
            >
              {linkingBot ? t('settings.telegram.preparing') : t('settings.telegram.connectBot')}
            </Button>
            <Button
              type="button"
              onClick={() => void handleCompleteBotLink()}
              disabled={linkingBot || saving || !canTestBot}
              variant="secondary"
              size="md"
              className="min-w-[112px] justify-center"
            >
              {linkingBot ? t('settings.telegram.linking') : t('settings.telegram.linkChat')}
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
              {testingBot ? t('settings.telegram.testing') : t('settings.telegram.testBot')}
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
        ) : null}
      </SettingsCard>

      {showControl ? <TelegramControlPanel controller={controller} /> : null}

      {showTemplates ? <TelegramTemplateStudio /> : null}
    </div>
  )
}

function TelegramCapabilitiesOverview({
  demoVideoUrl,
  onDemoVideoUrlChange,
  onSaveDemoVideoUrl,
}: {
  demoVideoUrl: string
  onDemoVideoUrlChange: (value: string) => void
  onSaveDemoVideoUrl: (value: string) => void
}) {
  const { t } = useI18n()
  const capabilities = [
    {
      icon: BellRing,
      title: t('settings.telegram.capabilities.deliveryTitle'),
      copy: t('settings.telegram.capabilities.deliveryCopy'),
    },
    {
      icon: MessageSquareText,
      title: t('settings.telegram.capabilities.signalCardsTitle'),
      copy: t('settings.telegram.capabilities.signalCardsCopy'),
    },
    {
      icon: Link2,
      title: t('settings.telegram.capabilities.setupTitle'),
      copy: t('settings.telegram.capabilities.setupCopy'),
    },
    {
      icon: ClipboardCheck,
      title: t('settings.telegram.capabilities.auditTitle'),
      copy: t('settings.telegram.capabilities.auditCopy'),
    },
    {
      icon: Repeat2,
      title: t('settings.telegram.capabilities.lifecycleTitle'),
      copy: t('settings.telegram.capabilities.lifecycleCopy'),
    },
    {
      icon: Sparkles,
      title: t('settings.telegram.capabilities.aiTitle'),
      copy: t('settings.telegram.capabilities.aiCopy'),
    },
    {
      icon: Smartphone,
      title: t('settings.telegram.capabilities.mobileTitle'),
      copy: t('settings.telegram.capabilities.mobileCopy'),
    },
    {
      icon: Settings2,
      title: t('settings.telegram.capabilities.personalizationTitle'),
      copy: t('settings.telegram.capabilities.personalizationCopy'),
    },
  ]

  return (
    <SettingsCard className="overflow-hidden bg-[hsl(var(--surface-soft)/0.16)] p-0">
      <div className="border-b border-border/55 px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Bot size={15} className="text-primary" />
              {t('settings.telegram.capabilities.title')}
            </div>
            <div className="mt-1 text-xs leading-5 text-muted-foreground">
              {t('settings.telegram.capabilities.copy')}
            </div>
          </div>
          <span className="rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary">
            {t('settings.telegram.capabilities.badge')}
          </span>
        </div>
      </div>
      <div className="grid gap-4 px-4 py-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.72fr)]">
        <div className="grid gap-3 md:grid-cols-2">
          {capabilities.map((item) => {
            const Icon = item.icon
            return (
              <div key={item.title} className="rounded-[14px] border border-border/60 bg-background/20 p-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Icon size={15} className="text-primary" />
                  {item.title}
                </div>
                <div className="mt-2 text-xs leading-5 text-muted-foreground">{item.copy}</div>
              </div>
            )
          })}
        </div>
        <div className="rounded-[14px] border border-border/60 bg-background/20 p-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Video size={15} className="text-primary" />
            {t('settings.telegram.demoVideo.title')}
          </div>
          <div className="mt-2 text-xs leading-5 text-muted-foreground">
            {t('settings.telegram.demoVideo.caption')}
          </div>
          {demoVideoUrl.trim() ? (
            <video
              src={demoVideoUrl.trim()}
              controls
              className="mt-3 aspect-video w-full rounded-lg border border-border/60 bg-black object-contain"
            />
          ) : (
            <div className="mt-3 flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.18)] text-xs text-muted-foreground">
              {t('settings.telegram.demoVideo.empty')}
            </div>
          )}
          <div className="mt-3 flex gap-2">
            <Input
              value={demoVideoUrl}
              onChange={(event) => onDemoVideoUrlChange(event.target.value)}
              placeholder={t('settings.telegram.demoVideo.placeholder')}
              className="h-9"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => onSaveDemoVideoUrl(demoVideoUrl)}
            >
              {t('settings.telegram.demoVideo.save')}
            </Button>
          </div>
        </div>
      </div>
    </SettingsCard>
  )
}

function BotModeCard({
  active,
  copy,
  icon: Icon,
  onClick,
  status,
  title,
}: {
  active: boolean
  copy: string
  icon: typeof Bot
  onClick: () => void
  status: string
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[122px] rounded-[14px] border p-3 text-left transition ${
        active
          ? 'border-primary/35 bg-primary/10 text-foreground'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.14)] text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.24)]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Icon size={16} className={active ? 'text-primary' : 'text-muted-foreground'} />
          {title}
        </div>
        <span className="rounded-full border border-border/60 bg-background/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]">
          {status}
        </span>
      </div>
      <div className="mt-2 text-xs leading-5">{copy}</div>
    </button>
  )
}
