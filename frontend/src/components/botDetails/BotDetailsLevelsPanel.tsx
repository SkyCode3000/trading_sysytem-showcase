import { useEffect, useMemo, useState } from 'react'
import type { BotOrderRecord, BotResponse } from '../../lib/api'
import { useI18n } from '../../i18n'
import { useBotChartStore } from '../../store/botChartStore'
import { buildBotOrderLevels } from '../botChart/botChartOverlayModel'
import type { BotChartOrderLevel } from '../chartCanvas/types'
import Button from '../ui/Button'
import { Panel, PanelContent } from '../ui/Panel'
import { EmptyPanel } from './BotDetailsUi'
import { formatNumber } from './botDetailsFormatters'

type BotDetailsLevelsPanelProps = {
  bot: BotResponse
  orders: BotOrderRecord[]
  modifyingLevelId: string | null
  onModifyLevel: (level: BotChartOrderLevel, price: number) => void
}

const roleTone: Record<string, string> = {
  stop_loss: 'text-[hsl(var(--tv-red))]',
  take_profit: 'text-[hsl(var(--tv-green))]',
  stop: 'text-[hsl(var(--tv-amber))]',
  entry: 'text-[hsl(var(--tv-blue))]',
  limit: 'text-[hsl(var(--tv-blue))]',
  target: 'text-[hsl(var(--tv-green))]',
}

const roleBorder: Record<string, string> = {
  stop_loss: 'border-l-[hsl(var(--tv-red))]',
  take_profit: 'border-l-[hsl(var(--tv-green))]',
  stop: 'border-l-[hsl(var(--tv-amber))]',
  entry: 'border-l-[hsl(var(--tv-blue))]',
  limit: 'border-l-[hsl(var(--tv-blue))]',
  target: 'border-l-[hsl(var(--tv-green))]',
}

export default function BotDetailsLevelsPanel({
  bot,
  orders,
  modifyingLevelId,
  onModifyLevel,
}: BotDetailsLevelsPanelProps) {
  const { t } = useI18n()
  const chartOrders = useBotChartStore((state) => state.botOrders)
  const [editingLevelId, setEditingLevelId] = useState<string | null>(null)
  const [draftPrice, setDraftPrice] = useState('')
  const sourceOrders = chartOrders.length > 0 ? chartOrders : orders
  const levels = useMemo(
    () => buildBotOrderLevels(sourceOrders, bot.stats?.position_qty),
    [bot.stats?.position_qty, sourceOrders],
  )

  useEffect(() => {
    if (!editingLevelId || levels.some((level) => level.id === editingLevelId)) return
    setEditingLevelId(null)
    setDraftPrice('')
  }, [editingLevelId, levels])

  const startEditing = (level: BotChartOrderLevel) => {
    setEditingLevelId(level.id)
    setDraftPrice(String(level.price))
  }

  const cancelEditing = () => {
    setEditingLevelId(null)
    setDraftPrice('')
  }

  const applyEditing = (level: BotChartOrderLevel) => {
    const nextPrice = Number(draftPrice.replace(',', '.'))
    if (!Number.isFinite(nextPrice) || nextPrice <= 0) return
    onModifyLevel(level, nextPrice)
    setEditingLevelId(null)
    setDraftPrice('')
  }

  return (
    <Panel>
      <PanelContent className="px-4 py-3">
        {levels.length === 0 ? (
          <EmptyPanel title={t('botDetails.noActiveLevels')} subtitle={t('botDetails.noActiveLevelsCopy')} />
        ) : (
          <div className="space-y-2">
            {levels.slice(0, 12).map((level) => (
              <div
                key={level.id}
                className={`rounded-lg border border-l-4 border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2 ${roleBorder[level.role] ?? 'border-l-border'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    className="min-w-0 text-left"
                    onClick={() => startEditing(level)}
                  >
                    <div className={`text-sm font-semibold ${roleTone[level.role] ?? 'text-foreground'}`}>
                      {level.label}
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {level.side.toUpperCase()} {level.orderType}
                    </div>
                  </button>
                  <div className="ml-auto min-w-[220px] text-right">
                    {editingLevelId === level.id ? (
                      <div className="flex items-center justify-end gap-2">
                        <input
                          value={draftPrice}
                          inputMode="decimal"
                          className="h-8 w-28 rounded-md border border-border/75 bg-background/72 px-2 text-right font-mono text-sm font-semibold text-foreground outline-none transition focus:border-[hsl(var(--primary)/0.55)]"
                          onChange={(event) => setDraftPrice(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') applyEditing(level)
                            if (event.key === 'Escape') cancelEditing()
                          }}
                          autoFocus
                        />
                        <Button
                          size="xs"
                          variant="secondary"
                          disabled={modifyingLevelId === level.id}
                          onClick={() => applyEditing(level)}
                        >
                          {modifyingLevelId === level.id ? '...' : t('common.apply')}
                        </Button>
                        <Button size="xs" variant="ghost" onClick={cancelEditing}>
                          {t('common.cancel')}
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="rounded-md border border-border/60 bg-background/42 px-2 py-1 font-mono text-sm font-semibold text-foreground transition hover:border-[hsl(var(--primary)/0.35)]"
                        onClick={() => startEditing(level)}
                      >
                        {formatNumber(level.price, 6)}
                      </button>
                    )}
                    <div className="mt-1 text-xs text-muted-foreground">{level.status}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </PanelContent>
    </Panel>
  )
}
