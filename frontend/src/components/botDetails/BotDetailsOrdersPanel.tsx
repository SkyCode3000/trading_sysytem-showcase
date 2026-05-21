import type { BotOrderRecord } from '../../lib/api'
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

const formatRejectionReason = (reason?: string | null) =>
  reason ? reason.replace(/_/g, ' ') : 'unknown reason'

export default function BotDetailsOrdersPanel({
  orders,
  isLoading,
  cancelingOrderId,
  onCancelOrder,
}: BotDetailsOrdersPanelProps) {
  return (
    <Panel>
      <PanelHeader className="px-4 py-3">
        <PanelTitle className="text-sm">Recent orders</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-2 px-4 py-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading orders...</div>
        ) : orders.length === 0 ? (
          <EmptyPanel title="No orders yet" subtitle="Once the bot submits orders, they will appear here." />
        ) : (
          orders.slice(0, 16).map((order) => {
            const status = order.status.toLowerCase()
            const canCancel = order.order_id && (status === 'new' || status === 'partially_filled')
            const rejectionReason = status === 'rejected' ? formatRejectionReason(order.rejection_reason) : null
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
                    Rejected: {rejectionReason}
                  </div>
                ) : null}

                <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>Filled {formatNumber(order.filled_qty, 4)}</span>
                    <span>Limit {formatNumber(order.price, 4)}</span>
                    <span>Stop {formatNumber(order.stop_price, 4)}</span>
                  </div>
                  <Button
                    onClick={() => order.order_id && onCancelOrder(order.order_id)}
                    disabled={!canCancel || cancelingOrderId === order.order_id}
                    variant="secondary"
                    size="xs"
                    className="rounded-full"
                  >
                    {cancelingOrderId === order.order_id ? '...' : 'Cancel'}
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
