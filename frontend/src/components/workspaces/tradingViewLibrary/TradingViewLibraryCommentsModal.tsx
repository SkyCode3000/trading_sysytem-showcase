import { Heart, MessageSquare, X } from 'lucide-react'
import type { TradingViewStoredComment } from '../../../lib/api'
import { useI18n } from '../../../i18n'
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

const mentionPattern = /(@[A-Za-z0-9_]+)/g

const initialsFor = (username?: string | null) => {
  const normalized = username?.trim()
  if (!normalized) return 'TV'
  const compact = normalized.replace(/^@/, '')
  if (compact.length <= 2) return compact.toUpperCase()
  return compact.slice(0, 2).toUpperCase()
}

const firstMentionFrom = (text: string) => text.trim().match(/^@[A-Za-z0-9_]+/)?.[0] ?? null

const renderCommentBody = (text: string, emptyLabel: string) => {
  const source = text.trim().length > 0 ? text : emptyLabel
  return source.split(mentionPattern).map((part, index) => {
    if (part.match(/^@[A-Za-z0-9_]+$/)) {
      return (
        <span
          key={`${part}-${index}`}
          className="mx-0.5 inline-flex items-center rounded-md border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.10)] px-1.5 py-0.5 text-[0.92em] font-semibold text-[hsl(var(--primary)/0.96)]"
        >
          {part}
        </span>
      )
    }

    return part
  })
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
  const { t } = useI18n()
  const commentCount = totalComments ?? comments.length

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={t('modal.tvComments.aria')}
      overlayClassName="backdrop-blur-sm md:px-4 md:py-4"
      panelClassName="flex h-[min(760px,calc(100dvh-40px))] w-full max-w-[980px] flex-col overflow-hidden rounded-lg"
    >
      <div className="flex items-start justify-between gap-4 border-b border-border/65 bg-[hsl(var(--surface-soft)/0.20)] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.88)]">
            <MessageSquare size={14} />
            {t('modal.tvComments.title')}
          </div>
          <h3 className="mt-2 truncate text-lg font-semibold text-foreground">{title}</h3>
          <div className="mt-1 text-xs text-muted-foreground">
            {loading
              ? t('modal.tvComments.loadingDiscussion')
              : commentCount === 1
                ? t('modal.tvComments.savedCommentOne')
                : t('modal.tvComments.savedComments', { count: formatCount(commentCount) })}
          </div>
        </div>
        <Button variant="ghost" size="xs" onClick={onClose} aria-label={t('modal.tvComments.closeAria')}>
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
            {t('modal.tvComments.loading')}
          </div>
        ) : !error && comments.length === 0 ? (
          <div className="grid h-full min-h-[240px] place-items-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] text-sm text-muted-foreground">
            {t('modal.tvComments.empty')}
          </div>
        ) : (
          <div className="space-y-3">
            {comments.map((comment) => {
              const author = comment.author_username || t('modal.tvComments.userFallback')
              const firstMention = firstMentionFrom(comment.body_text)
              const depth = Math.min(Math.max(comment.depth, 0), 3)

              return (
                <article
                  key={comment.comment_id}
                  className="relative rounded-xl border border-border/65 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.20),hsl(var(--surface)/0.18))] px-4 py-3 shadow-[0_10px_28px_hsl(var(--shadow)/0.10)]"
                  style={{ marginLeft: `${depth * 18}px` }}
                >
                  {depth > 0 ? (
                    <div className="absolute -left-3 top-4 h-[calc(100%-2rem)] w-px bg-[hsl(var(--primary)/0.28)]" />
                  ) : null}

                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-[linear-gradient(135deg,hsl(var(--primary)/0.22),hsl(var(--surface-soft)/0.45))] text-xs font-bold text-[hsl(var(--primary)/0.96)]">
                      {comment.author_avatar_url ? (
                        <img
                          src={comment.author_avatar_url}
                          alt=""
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        initialsFor(author)
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {author}
                            </span>
                            {firstMention ? (
                              <span className="inline-flex items-center rounded-full border border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--primary)/0.07)] px-2 py-0.5 text-[10px] font-semibold text-[hsl(var(--primary)/0.88)]">
                                {t('modal.tvComments.replyingTo', { mention: firstMention })}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted-foreground">
                            {formatCommentDate(comment.source_created_at)}
                          </div>
                        </div>

                        {typeof comment.likes_count === 'number' && comment.likes_count > 0 ? (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-border/65 bg-[hsl(var(--surface-soft)/0.34)] px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                            <Heart
                              size={12}
                              className="fill-[hsl(var(--tv-red)/0.16)] text-[hsl(var(--tv-red)/0.62)]"
                            />
                            {formatCount(comment.likes_count)}
                          </div>
                        ) : null}
                      </div>

                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[hsl(var(--foreground)/0.88)]">
                        {renderCommentBody(comment.body_text, t('modal.tvComments.emptyComment'))}
                      </p>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </div>
    </Modal>
  )
}
