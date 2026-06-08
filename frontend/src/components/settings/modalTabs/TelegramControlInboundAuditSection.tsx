import { History, RefreshCw } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import {
  TelegramPreviewErrorBox,
  TelegramPreviewJsonBlock,
  TelegramPreviewRow,
} from './TelegramControlPreviewLabBlocks'
import { formatTelegramPreviewDate } from './telegramControlPreviewLabModel'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlInboundAuditSection({
  controller,
}: {
  controller: TelegramSettingsController
}) {
  const { t } = useI18n()
  return (
    <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <History size={15} className="text-primary" />
          {t('settings.telegram.control.inboundAudit.title')}
        </div>
        <Button
          type="button"
          variant="subtle"
          size="xs"
          onClick={() => void controller.refreshInboundEvents()}
          disabled={controller.loadingInboundEvents}
        >
          <RefreshCw size={12} />
          {controller.loadingInboundEvents ? t('common.loading') : t('common.refresh')}
        </Button>
      </div>

      {controller.inboundEventsError ? (
        <TelegramPreviewErrorBox message={controller.inboundEventsError} />
      ) : null}

      <div className="mt-3 grid gap-2 md:grid-cols-[1fr_1fr_minmax(0,1.4fr)]">
        <Select
          value={controller.inboundEventStatusFilter}
          onChange={(event) => controller.setInboundEventStatusFilter(event.target.value)}
          aria-label={t('settings.telegram.control.inboundAudit.statusFilterAria')}
        >
          <option value="all">{t('settings.telegram.control.filter.allStatuses')}</option>
          <option value="queued">{t('settings.telegram.control.status.queued')}</option>
          <option value="processed">{t('settings.telegram.control.status.processed')}</option>
          <option value="processing">{t('settings.telegram.control.status.processing')}</option>
          <option value="failed">{t('settings.telegram.control.status.failed')}</option>
          <option value="queue_full">{t('settings.telegram.control.status.queueFull')}</option>
          <option value="rate_limited">{t('settings.telegram.control.status.rateLimited')}</option>
          <option value="duplicate_processing">{t('settings.telegram.control.status.duplicateProcessing')}</option>
          <option value="disabled">{t('settings.telegram.control.status.disabled')}</option>
          <option value="unlinked">{t('settings.telegram.control.status.unlinked')}</option>
        </Select>
        <Select
          value={controller.inboundEventKindFilter}
          onChange={(event) => controller.setInboundEventKindFilter(event.target.value)}
          aria-label={t('settings.telegram.control.inboundAudit.kindFilterAria')}
        >
          <option value="all">{t('settings.telegram.control.filter.allKinds')}</option>
          <option value="text">{t('settings.telegram.control.kind.text')}</option>
          <option value="voice">{t('settings.telegram.control.kind.voice')}</option>
          <option value="callback">{t('settings.telegram.control.kind.callback')}</option>
          <option value="ignored">{t('settings.telegram.control.kind.ignored')}</option>
        </Select>
        <Input
          value={controller.inboundEventChatFilter}
          onChange={(event) => controller.setInboundEventChatFilter(event.target.value)}
          placeholder={t('settings.telegram.control.inboundAudit.chatPlaceholder')}
          aria-label={t('settings.telegram.control.inboundAudit.chatFilterAria')}
        />
      </div>

      <div className="mt-3 space-y-2">
        {controller.inboundEvents.length === 0 && !controller.loadingInboundEvents ? (
          <div className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
            {t('settings.telegram.control.inboundAudit.empty')}
          </div>
        ) : null}
        {controller.inboundEvents.slice(0, 8).map((event) => (
          <button
            type="button"
            key={event.id}
            className={`w-full rounded-[12px] border px-3 py-2 text-left text-xs leading-5 transition-colors ${
              controller.selectedInboundEventId === event.id
                ? 'border-primary/45 bg-primary/10'
                : 'border-border/60 bg-background/25 hover:border-primary/35'
            }`}
            onClick={() => void controller.loadInboundEventDetail(event.id)}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-foreground">{event.event_kind}</span>
              <span className="text-muted-foreground">{event.status}</span>
            </div>
            <div className="mt-1 truncate text-muted-foreground">
              {event.text_preview ?? event.error_message ?? event.chat_id ?? event.id}
            </div>
          </button>
        ))}
      </div>

      {controller.inboundEventDetailError ? (
        <TelegramPreviewErrorBox message={controller.inboundEventDetailError} />
      ) : null}

      {controller.loadingInboundEventDetail ? (
        <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
          {t('settings.telegram.control.inboundAudit.loadingDetail')}
        </div>
      ) : null}

      {controller.inboundEventDetail ? (
        <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
          <TelegramPreviewRow label={t('settings.telegram.control.inboundAudit.event')} value={controller.inboundEventDetail.id} />
          <TelegramPreviewRow label={t('settings.telegram.control.inboundAudit.chat')} value={controller.inboundEventDetail.chat_id ?? t('common.none')} />
          <TelegramPreviewRow label={t('settings.telegram.control.inboundAudit.update')} value={String(controller.inboundEventDetail.update_id)} />
          <TelegramPreviewRow
            label={t('settings.telegram.control.inboundAudit.updated')}
            value={formatTelegramPreviewDate(controller.inboundEventDetail.updated_at)}
          />
          {controller.inboundEventDetail.error_message ? (
            <div className="border-t border-border/50 pt-2 text-[hsl(var(--tv-red))]">
              {controller.inboundEventDetail.error_message}
            </div>
          ) : null}
          <TelegramPreviewJsonBlock label={t('settings.telegram.control.inboundAudit.payload')} value={controller.inboundEventDetail.payload_preview} />
          <TelegramPreviewJsonBlock label={t('settings.telegram.control.inboundAudit.command')} value={controller.inboundEventDetail.command_preview} />
          <TelegramPreviewJsonBlock label={t('settings.telegram.control.inboundAudit.ai')} value={controller.inboundEventDetail.ai_preview} />
          <TelegramPreviewJsonBlock label={t('settings.telegram.control.inboundAudit.voice')} value={controller.inboundEventDetail.voice_preview} />
        </div>
      ) : null}
    </div>
  )
}
