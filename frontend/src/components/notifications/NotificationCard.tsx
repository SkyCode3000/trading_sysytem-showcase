import type { UserNotification } from '../../lib/api'
import { CATEGORY_LABELS, formatRelativeTime, severityStyles } from './notificationDisplay'

export function NotificationCard({
  notification,
  onRead,
}: {
  notification: UserNotification
  onRead: (id: string) => void
}) {
  const unread = !notification.read_at
  const toneClass = severityStyles[notification.severity] ?? severityStyles.info
  const categoryLabel = CATEGORY_LABELS[notification.category] ?? notification.category

  return (
    <div
      className={`rounded-[18px] border px-4 py-4 transition-colors ${
        unread
          ? 'border-border/70 bg-[hsl(var(--surface-soft)/0.34)]'
          : 'border-border/45 bg-[hsl(var(--surface-soft)/0.16)]'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="space-y-2">
          <div
            className={`inline-flex min-w-[76px] items-center justify-center rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] ${toneClass}`}
          >
            {notification.severity}
          </div>
          <div className="inline-flex items-center justify-center rounded-full border border-border/70 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {categoryLabel}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-foreground">
                {notification.title}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {formatRelativeTime(notification.created_at)}
              </div>
            </div>
            {unread ? (
              <button
                type="button"
                onClick={() => onRead(notification.id)}
                className="rounded-full border border-primary/20 px-2.5 py-1 text-[11px] font-medium text-primary transition hover:bg-primary/10"
              >
                Mark read
              </button>
            ) : (
              <div className="text-[11px] text-muted-foreground">Read</div>
            )}
          </div>
          <div className="mt-2 text-sm leading-6 text-foreground/90">{notification.message}</div>
        </div>
      </div>
    </div>
  )
}
