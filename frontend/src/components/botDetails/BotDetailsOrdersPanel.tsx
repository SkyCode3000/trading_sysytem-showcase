import type { BotOrderRecord } from '../../lib/api'
import { useI18n } from '../../i18n'
import Button from '../ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import { EmptyPanel } from './BotDetailsUi'
import { formatNumber, formatTime } from './botDetailsFormatters'

type BotDetailsOrdersPanelProps = {
  orders: BotOrderRecord[]
  isLoading: boolean
  cancelingOrderId: string | null
  onCancelOrder: (orderId: string) => void
}

const formatRejectionReason = (reason: string | null | undefined, fallback: string) =>
  reason ? reason.replace(/_/g, ' ') : fallback

export default function BotDetailsOrdersPanel({
  orders,
  isLoading,
  cancelingOrderId,
  onCancelOrder,
}: BotDetailsOrdersPanelProps) {
  const { t } = useI18n()
  return (
    <Panel>
      <PanelHeader className="px-4 py-3">
        <PanelTitle className="text-sm">{t('botDetails.recentOrders')}</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-2 px-4 py-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">{t('botDetails.loadingOrders')}</div>
        ) : orders.length === 0 ? (
          <EmptyPanel title={t('botDetails.noOrdersYet')} subtitle={t('botDetails.noOrdersCopy')} />
        ) : (
          orders.slice(0, 16).map((order) => {
            const status = order.status.toLowerCase()
            const canCancel = order.order_id && (status === 'new' || status === 'partially_filled')
            const rejectionReason = status === 'rejected' ? formatRejectionReason(order.rejection_reason, t('botDetails.unknownReason')) : null
            return (
              <div
                key={order.id}
                className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {order.side.toUpperCase()} {formatNumber(order.qty, 4)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {order.order_type} | {formatTime(order.created_at)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-foreground">
                      {formatNumber(order.avg_fill_price ?? order.price, 4)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{order.status}</div>
                  </div>
                </div>
                {rejectionReason ? (
                  <div className="mt-2 rounded bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                    {t('botDetails.rejected')}: {rejectionReason}
                  </div>
                ) : null}

                <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>{t('botDetails.filled')} {formatNumber(order.filled_qty, 4)}</span>
                    <span>{t('botDetails.limit')} {formatNumber(order.price, 4)}</span>
                    <span>{t('botDetails.stop')} {formatNumber(order.stop_price, 4)}</span>
                  </div>
                  <Button
                    onClick={() => order.order_id && onCancelOrder(order.order_id)}
                    disabled={!canCancel || cancelingOrderId === order.order_id}
                    variant="secondary"
                    size="xs"
                    className="rounded-full"
                  >
                    {cancelingOrderId === order.order_id ? '...' : t('common.cancel')}
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </PanelContent>
    </Panel>
  )
}
