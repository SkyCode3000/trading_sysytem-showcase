import { CheckCheck, MessageCircleWarning } from 'lucide-react'
import type { UserNotification } from '../../lib/api'
import { useI18n } from '../../i18n'
import Button from '../ui/Button'
import { NotificationCard } from './NotificationCard'

type NotificationsInboxProps = {
  notifications: UserNotification[]
  isLoading: boolean
  hasUnread: boolean
  onMarkAllRead: () => void
  onMarkRead: (id: string) => void
}

export default function NotificationsInbox({
  notifications,
  isLoading,
  hasUnread,
  onMarkAllRead,
  onMarkRead,
}: NotificationsInboxProps) {
  const { t } = useI18n()
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 rounded-[16px] border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] px-4 py-3">
        <div>
          <div className="text-sm font-semibold text-foreground">{t('notifications.activityInbox')}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {t('notifications.activityInboxCopy')}
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onMarkAllRead} disabled={!hasUnread}>
          <CheckCheck size={14} />
          {t('notifications.markAllRead')}
        </Button>
      </div>

      {isLoading && notifications.length === 0 ? (
        <div className="rounded-[18px] border border-border/50 bg-[hsl(var(--surface-soft)/0.24)] px-5 py-5 text-sm text-muted-foreground">
          {t('notifications.loading')}
        </div>
      ) : notifications.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-5 py-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-[14px] bg-[linear-gradient(135deg,hsl(var(--primary)/0.18),hsl(var(--tv-blue)/0.1))] text-primary">
            <MessageCircleWarning size={18} />
          </div>
          <div className="mt-3 text-sm font-semibold text-foreground">{t('notifications.emptyInbox')}</div>
          <div className="mt-1 text-xs text-muted-foreground">{t('notifications.emptyInboxCopy')}</div>
        </div>
      ) : (
        <div className="space-y-3">
          {notifications.map((notification) => (
            <NotificationCard key={notification.id} notification={notification} onRead={onMarkRead} />
          ))}
        </div>
      )}
    </>
  )
}
