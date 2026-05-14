import {
  ExternalLink,
  Eye,
  Heart,
  MessageSquare,
  RefreshCw,
} from 'lucide-react'
import { useState } from 'react'
import {
  api,
  type TradingViewImportedScript,
  type TradingViewSearchItem,
  type TradingViewStoredComment,
} from '../../../lib/api'
import Button from '../../ui/Button'
import {
  formatCount,
  formatDate,
  isCompileCheckActive,
  type ImportActionMode,
  type TradingViewImportingState,
} from './tradingViewLibraryModel'
import TradingViewLibraryCommentsModal from './TradingViewLibraryCommentsModal'
import { TradingViewPreviewImage } from './TradingViewPreviewImage'

interface TradingViewLibraryResultCardProps {
  item: TradingViewSearchItem
  importedItem: TradingViewImportedScript | null
  importingState: TradingViewImportingState
  onImport: (
    item: TradingViewSearchItem,
    mode: ImportActionMode,
  ) => Promise<TradingViewImportedScript | null | void> | TradingViewImportedScript | null | void
  onOpenScriptInStudio: (scriptId: string) => Promise<unknown> | void
  onOpenPreview: (src: string, alt: string) => void
}

type CommentsState = {
  open: boolean
  loading: boolean
  error: string | null
  comments: TradingViewStoredComment[]
  totalComments: number | null
}

const resultActionLinkClassName =
  'inline-flex min-h-9 shrink-0 items-center justify-center gap-2 rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.62)] px-3.5 py-2 text-xs font-medium leading-none text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)] transition-all duration-200 hover:border-border hover:bg-[hsl(var(--surface-soft)/0.78)]'

const isTradingViewImportedScript = (
  value: TradingViewImportedScript | null | void,
): value is TradingViewImportedScript =>
  Boolean(value && typeof value === 'object' && 'script_id' in value)

export default function TradingViewLibraryResultCard({
  item,
  importedItem,
  importingState,
  onImport,
  onOpenScriptInStudio,
  onOpenPreview,
}: TradingViewLibraryResultCardProps) {
  const isImported = Boolean(importedItem)
  const importedScriptId = importedItem?.script_id ?? null
  const isImporting = importingState?.externalId === item.external_id
  const importMode = isImporting ? importingState?.mode ?? null : null
  const isChecking = isCompileCheckActive(importedItem?.engine_last_status)
  const visibleCommentsCount =
    importedItem?.comments_count ?? item.comments_count ?? importedItem?.stored_comments_count ?? 0
  const [commentsState, setCommentsState] = useState<CommentsState>({
    open: false,
    loading: false,
    error: null,
    comments: [],
    totalComments: null,
  })
  const commentsBusy = commentsState.loading || (isImporting && importMode === 'library')

  const closeComments = () => {
    setCommentsState((current) => ({ ...current, open: false }))
  }

  const openComments = async () => {
    setCommentsState({
      open: true,
      loading: true,
      error: null,
      comments: [],
      totalComments: null,
    })

    try {
      const imported = importedItem ?? (await onImport(item, 'library'))
      if (!isTradingViewImportedScript(imported)) {
        throw new Error('Script must be saved in the database before comments can be opened.')
      }

      const response = await api.tradingviewListImportComments(imported.script_id)
      setCommentsState({
        open: true,
        loading: false,
        error: null,
        comments: response.items,
        totalComments: response.total_comments,
      })
    } catch (error) {
      setCommentsState({
        open: true,
        loading: false,
        error: error instanceof Error ? error.message : 'Failed to load TradingView comments.',
        comments: [],
        totalComments: null,
      })
    }
  }

  return (
    <>
      <article className="overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)]">
        <div className="grid gap-4 p-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <div className="min-h-[188px] overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] lg:h-full lg:min-h-[220px]">
            <TradingViewPreviewImage
              src={item.preview_image_url}
              alt={item.name}
              onOpen={onOpenPreview}
            />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-lg font-semibold text-foreground">{item.name}</div>
                <div className="mt-1 text-sm text-muted-foreground">
                  {item.author_username || 'Unknown author'} - {item.script_type || 'strategy'}
                </div>
              </div>
              <TradingViewLibraryResultBadges
                importedItem={importedItem}
                isImported={isImported}
                isChecking={isChecking}
              />
            </div>

            <TradingViewLibraryResultStats item={item} />

            {item.description ? (
              <p className="mt-4 line-clamp-4 text-sm leading-7 text-muted-foreground">
                {item.description}
              </p>
            ) : (
              <p className="mt-4 text-sm leading-7 text-muted-foreground">
                TradingView did not expose a description preview for this publication.
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              <a
                href={item.detail_url}
                target="_blank"
                rel="noreferrer"
                className={resultActionLinkClassName}
              >
                Open page
                <ExternalLink size={13} />
              </a>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  importedScriptId
                    ? void onOpenScriptInStudio(importedScriptId)
                    : void onImport(item, 'studio')
                }
                disabled={isImporting}
              >
                {isImporting && importMode === 'studio' ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Eye size={14} />
                )}
                {isImported
                  ? 'Open in Studio'
                  : importMode === 'studio'
                    ? 'Importing to Studio'
                    : 'Open in Studio'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void openComments()}
                disabled={commentsBusy || isImporting}
                title={isImported ? 'Open saved TradingView comments' : 'Save in DB and open comments'}
              >
                {commentsBusy ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <MessageSquare size={14} />
                )}
                Comments {formatCount(visibleCommentsCount)}
              </Button>
            </div>
          </div>
        </div>
      </article>

      <TradingViewLibraryCommentsModal
        open={commentsState.open}
        title={item.name}
        comments={commentsState.comments}
        totalComments={commentsState.totalComments}
        loading={commentsState.loading}
        error={commentsState.error}
        onClose={closeComments}
      />
    </>
  )
}

function TradingViewLibraryResultBadges({
  importedItem,
  isImported,
  isChecking,
}: {
  importedItem: TradingViewImportedScript | null
  isImported: boolean
  isChecking: boolean
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {isImported ? (
        <span
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[11px] font-bold text-[hsl(var(--primary)/0.95)]"
          title="Saved in DB"
        >
          S
        </span>
      ) : null}
      {importedItem?.engine_debug_required ? (
        <span
          className="rounded-full border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-1 text-[11px] font-medium text-destructive"
          title={importedItem.engine_last_error ?? 'Saved import still needs engine debugging.'}
        >
          Engine issue
        </span>
      ) : null}
      {isImported && isChecking ? (
        <span className="rounded-full border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.1)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.92)]">
          Checking...
        </span>
      ) : null}
    </div>
  )
}

function TradingViewLibraryResultStats({ item }: { item: TradingViewSearchItem }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
      <span className="rounded-full border border-border/70 px-2 py-1">
        <Heart size={11} className="mr-1 inline-block" />
        {formatCount(item.likes_count)}
      </span>
      <span className="rounded-full border border-border/70 px-2 py-1">
        <MessageSquare size={11} className="mr-1 inline-block" />
        {formatCount(item.comments_count)}
      </span>
      <span className="rounded-full border border-border/70 px-2 py-1">
        <Eye size={11} className="mr-1 inline-block" />
        {formatCount(item.views_count)}
      </span>
      <span className="rounded-full border border-border/70 px-2 py-1">
        Created {formatDate(item.source_created_at)}
      </span>
      <span className="rounded-full border border-border/70 px-2 py-1">
        Updated {formatDate(item.source_updated_at || item.source_created_at)}
      </span>
    </div>
  )
}
