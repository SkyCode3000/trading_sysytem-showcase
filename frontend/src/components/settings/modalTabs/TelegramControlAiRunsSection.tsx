import { BrainCircuit, RefreshCw } from 'lucide-react'
import { useI18n } from '../../../i18n'
import Button from '../../ui/Button'
import Select from '../../ui/Select'
import { TelegramPreviewErrorBox } from './TelegramControlPreviewLabBlocks'
import {
  formatTelegramLatency,
  formatTelegramPreviewDate,
} from './telegramControlPreviewLabModel'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlAiRunsSection({
  controller,
}: {
  controller: TelegramSettingsController
}) {
  const { t } = useI18n()
  return (
    <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <BrainCircuit size={15} className="text-primary" />
          {t('settings.telegram.control.aiRuns.title')}
        </div>
        <Button
          type="button"
          variant="subtle"
          size="xs"
          onClick={() => void controller.refreshAiRuns()}
          disabled={controller.loadingAiRuns}
        >
          <RefreshCw size={12} />
          {controller.loadingAiRuns ? t('common.loading') : t('common.refresh')}
        </Button>
      </div>

      {controller.aiRunsError ? (
        <TelegramPreviewErrorBox message={controller.aiRunsError} />
      ) : null}

      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <Select
          value={controller.aiRunStatusFilter}
          onChange={(event) => controller.setAiRunStatusFilter(event.target.value)}
          aria-label={t('settings.telegram.control.aiRuns.statusFilterAria')}
        >
          <option value="all">{t('settings.telegram.control.filter.allStatuses')}</option>
          <option value="succeeded">{t('settings.telegram.control.status.succeeded')}</option>
          <option value="failed">{t('settings.telegram.control.status.failed')}</option>
          <option value="refused">{t('settings.telegram.control.status.refused')}</option>
        </Select>
        <Select
          value={controller.aiRunSourceFilter}
          onChange={(event) => controller.setAiRunSourceFilter(event.target.value)}
          aria-label={t('settings.telegram.control.aiRuns.sourceFilterAria')}
        >
          <option value="all">{t('settings.telegram.control.filter.allSources')}</option>
          <option value="ai_gateway">{t('settings.telegram.control.source.aiGateway')}</option>
          <option value="local_fallback">{t('settings.telegram.control.source.localFallback')}</option>
          <option value="telegram_control_policy">{t('settings.telegram.control.source.policy')}</option>
        </Select>
        <Select
          value={controller.aiRunProviderFilter}
          onChange={(event) => controller.setAiRunProviderFilter(event.target.value)}
          aria-label={t('settings.telegram.control.aiRuns.providerFilterAria')}
        >
          <option value="all">{t('settings.telegram.control.filter.allProviders')}</option>
          <option value="openrouter">OpenRouter</option>
          <option value="local_rule_engine">{t('settings.telegram.control.provider.localRuleEngine')}</option>
          <option value="policy">{t('settings.telegram.control.source.policy')}</option>
        </Select>
      </div>

      <div className="mt-3 space-y-2">
        {controller.aiRuns.length === 0 && !controller.loadingAiRuns ? (
          <div className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
            {t('settings.telegram.control.aiRuns.empty')}
          </div>
        ) : null}
        {controller.aiRuns.slice(0, 8).map((run) => (
          <div
            key={run.id}
            className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-mono text-foreground">
                {run.intent_mode ?? run.task}
              </span>
              <span className="shrink-0 text-muted-foreground">{run.status}</span>
            </div>
            <div className="mt-1 grid gap-x-3 gap-y-1 text-muted-foreground md:grid-cols-2">
              <span className="truncate">{t('settings.telegram.control.aiRuns.provider')}: {run.provider}</span>
              <span className="truncate">{t('settings.telegram.control.aiRuns.source')}: {run.source}</span>
              <span className="truncate">{t('settings.telegram.control.aiRuns.model')}: {run.model ?? t('common.none')}</span>
              <span className="truncate">{t('settings.telegram.control.aiRuns.latency')}: {formatTelegramLatency(run.latency_ms)}</span>
              <span className="truncate">{t('settings.telegram.control.aiRuns.capability')}: {run.proposed_capability_id ?? t('settings.telegram.control.aiRuns.answerOnly')}</span>
              <span className="truncate">{t('settings.telegram.control.aiRuns.created')}: {formatTelegramPreviewDate(run.created_at)}</span>
            </div>
            {run.error ? (
              <div className="mt-2 border-t border-border/50 pt-2 text-[hsl(var(--tv-red))]">
                {run.error}
              </div>
            ) : null}
            {run.redacted_preview ? (
              <div className="mt-2 max-h-20 overflow-y-auto border-t border-border/50 pt-2 text-muted-foreground">
                {run.redacted_preview}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}
