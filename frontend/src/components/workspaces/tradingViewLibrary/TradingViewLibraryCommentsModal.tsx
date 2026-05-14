import { Heart, MessageSquare, X } from 'lucide-react'
import type { TradingViewStoredComment } from '../../../lib/api'
import Button from '../../ui/Button'
import Modal from '../../ui/Modal'
import { formatCount } from './tradingViewLibraryModel'

type TradingViewLibraryCommentsModalProps = {
  open: boolean
  title: string
  comments: TradingViewStoredComment[]
  totalComments: number | null
  loading: boolean
  error: string | null
  onClose: () => void
}

const formatCommentDate = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Intl.DateTimeFormat([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export default function TradingViewLibraryCommentsModal({
  open,
  title,
  comments,
  totalComments,
  loading,
  error,
  onClose,
}: TradingViewLibraryCommentsModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel="TradingView comments"
      overlayClassName="px-4 py-4 backdrop-blur-sm"
      panelClassName="flex h-[min(760px,calc(100vh-40px))] w-full max-w-[980px] flex-col overflow-hidden rounded-lg"
    >
      <div className="flex items-start justify-between gap-4 border-b border-border/65 bg-[hsl(var(--surface-soft)/0.20)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.88)]">
            <MessageSquare size={14} />
            TradingView comments
          </div>
          <h3 className="mt-2 truncate text-lg font-semibold text-foreground">{title}</h3>
          <div className="mt-1 text-xs text-muted-foreground">
            {loading
              ? 'Loading discussion...'
              : `${formatCount(totalComments ?? comments.length)} saved comment${
                  (totalComments ?? comments.length) === 1 ? '' : 's'
                }`}
          </div>
        </div>
        <Button variant="ghost" size="xs" onClick={onClose} aria-label="Close comments">
          <X size={15} />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {error ? (
          <div className="rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : null}

        {loading ? (
          <div className="grid h-full min-h-[240px] place-items-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] text-sm text-muted-foreground">
            Importing and loading comments...
          </div>
        ) : !error && comments.length === 0 ? (
          <div className="grid h-full min-h-[240px] place-items-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] text-sm text-muted-foreground">
            No comments were saved for this TradingView script yet.
          </div>
        ) : (
          <div className="space-y-3">
            {comments.map((comment) => (
              <article
                key={comment.comment_id}
                className="rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.14)] px-4 py-3"
                style={{ marginLeft: `${Math.min(Math.max(comment.depth, 0), 3) * 14}px` }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-foreground">
                      {comment.author_username || 'TradingView user'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatCommentDate(comment.source_created_at)}
                    </div>
                  </div>
                  {typeof comment.likes_count === 'number' && comment.likes_count > 0 ? (
                    <div className="inline-flex items-center gap-1 rounded-full border border-border/65 px-2 py-1 text-[11px] text-muted-foreground">
                      <Heart size={11} />
                      {formatCount(comment.likes_count)}
                    </div>
                  ) : null}
                </div>
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[hsl(var(--foreground)/0.86)]">
                  {comment.body_text || 'Empty comment'}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}
