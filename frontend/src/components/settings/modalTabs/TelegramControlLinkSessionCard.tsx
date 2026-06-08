import { Clock3, Link2, RefreshCw, Trash2 } from 'lucide-react'
import Button from '../../ui/Button'
import { formatTelegramControlExpiry } from './TelegramControlPanelModel'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlLinkSessionCard({
  controller,
  linked,
}: {
  controller: TelegramSettingsController
  linked: boolean
}) {
  const expiryLabel = formatTelegramControlExpiry(controller.botLinkExpiresAt)

  return (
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
  )
}
