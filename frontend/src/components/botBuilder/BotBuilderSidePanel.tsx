import { Search } from 'lucide-react'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { NumericInput } from '../settings/SettingsControls'
import Button from '../ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import { FieldLabel, SummaryChip, SummaryRow } from './BotBuilderUi'
import {
  DEFAULT_HISTORY_LIMIT,
  formatCount,
  formatTimeframeLabel,
  pickerButtonClassName,
} from './botBuilderHelpers'

type BotBuilderSidePanelProps = {
  error: string | null
  historyLimit: number
  inputCount: number
  isCreating: boolean
  isLoadingInputs: boolean
  isLoadingSetup: boolean
  onCancel: () => void
  onCreate: () => void
  onOpenSymbolModal: () => void
  setHistoryLimit: (value: number) => void
  setTimeframe: (value: string) => void
  scriptIsStrategy: boolean
  scriptId: string | null
  scriptName: string | null
  symbol: string
  timeframe: string
  timeframeOptions: string[]
}

export function BotBuilderSidePanel({
  error,
  historyLimit,
  inputCount,
  isCreating,
  isLoadingInputs,
  isLoadingSetup,
  onCancel,
  onCreate,
  onOpenSymbolModal,
  setHistoryLimit,
  setTimeframe,
  scriptIsStrategy,
  scriptId,
  scriptName,
  symbol,
  timeframe,
  timeframeOptions,
}: BotBuilderSidePanelProps) {
  const { t } = useI18n()
  return (
    <div className="space-y-4">
      <Panel>
        <PanelHeader className="px-4 py-3">
          <PanelTitle className="text-sm">{t('botBuilder.market')}</PanelTitle>
        </PanelHeader>
        <PanelContent className="space-y-4 px-4 py-4">
          <div>
            <FieldLabel>{t('botBuilder.symbol')}</FieldLabel>
            <button
              type="button"
              onClick={onOpenSymbolModal}
              className={pickerButtonClassName}
            >
              <div className="min-w-0">
                <div className="font-mono text-sm font-semibold text-foreground">{symbol}</div>
                <div className="mt-1 text-xs text-muted-foreground">{t('botBuilder.exchangeMarket')}</div>
              </div>
              <Search size={14} className="text-muted-foreground transition group-hover:text-foreground" />
            </button>
          </div>

          <div>
            <FieldLabel>{t('botBuilder.timeframe')}</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {timeframeOptions.map((option) => {
                const selected = timeframe === option
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTimeframe(option)}
                    className={cn(
                      'inline-flex items-center rounded-[12px] border px-3 py-1.5 text-xs font-medium transition',
                      selected
                        ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                        : 'border-border/80 bg-[hsl(var(--surface-soft)/0.42)] text-foreground/88 hover:border-primary/16 hover:text-foreground',
                    )}
                  >
                    {option}
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <FieldLabel>{t('botBuilder.warmupBars')}</FieldLabel>
            <NumericInput
              value={historyLimit}
              onChange={(value) => setHistoryLimit(Math.max(100, Math.trunc(value)))}
              min={100}
              step={50}
              fallbackValue={DEFAULT_HISTORY_LIMIT}
              size="md"
              stepperVisibility="always"
              align="right"
              className="w-full"
            />
            <div className="mt-2 text-xs text-muted-foreground">
              {t('botBuilder.warmupCopy', { count: formatCount(historyLimit) })}
            </div>
          </div>
        </PanelContent>
      </Panel>

      <Panel>
        <PanelHeader className="px-4 py-3">
          <PanelTitle className="text-sm">{t('botBuilder.readyToCreate')}</PanelTitle>
        </PanelHeader>
        <PanelContent className="space-y-3 px-4 py-4">
          <SummaryRow label={t('botBuilder.script')} value={scriptName ?? t('botBuilder.notSelected')} />
          <SummaryRow label={t('botBuilder.market')} value={`${symbol} / ${formatTimeframeLabel(timeframe)}`} />
          <SummaryRow label={t('botBuilder.warmup')} value={`${formatCount(historyLimit)} ${t('botBuilder.bars')}`} />
          <SummaryRow label={t('botBuilder.inputs')} value={formatCount(inputCount)} />

          {error ? (
            <div
              className="rounded-[14px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-3 text-xs text-[hsl(var(--tv-red))]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2 pt-1">
            <SummaryChip label={t('botBuilder.mode')} value={t('botBuilder.realtime')} />
            <SummaryChip label={t('botBuilder.feed')} value={t('botBuilder.tickDriven')} />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              size="md"
              onClick={onCancel}
              disabled={isCreating}
              className="min-w-[108px] whitespace-nowrap"
            >
              {t('common.cancel')}
            </Button>
            <Button
              onClick={onCreate}
              disabled={isCreating || !scriptId || !scriptIsStrategy || isLoadingSetup || isLoadingInputs}
              variant="primary"
              size="md"
              className="min-w-[144px] whitespace-nowrap"
            >
              {isCreating ? t('botBuilder.creating') : t('bots.createBot')}
            </Button>
          </div>
        </PanelContent>
      </Panel>
    </div>
  )
}
