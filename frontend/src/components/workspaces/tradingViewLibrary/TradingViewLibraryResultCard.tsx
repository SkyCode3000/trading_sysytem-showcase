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
  'inline-flex min-h-9 w-11 shrink-0 items-center justify-center rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.62)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)] transition-all duration-200 hover:border-border hover:bg-[hsl(var(--surface-soft)/0.78)]'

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
  const author = item.author_username || 'Unknown author'
  const scriptTypeLabel = item.script_type || 'strategy'
  const previewImageSource = resolveTradingViewPreviewSource(item)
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
      <article className="group flex h-full min-h-[420px] flex-col overflow-hidden rounded-lg border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.24),hsl(var(--surface-soft)/0.08))] shadow-[0_18px_46px_hsl(var(--shadow)/0.16)] transition-all duration-200 hover:-translate-y-[2px] hover:border-[hsl(var(--primary)/0.34)] hover:shadow-[0_24px_60px_hsl(var(--shadow)/0.24)] sm:min-h-[452px]">
        <div className="relative aspect-[16/9] overflow-hidden border-b border-border/70 bg-[hsl(var(--surface-strong)/0.96)] sm:aspect-[16/8.4]">
          <TradingViewPreviewImage
            src={previewImageSource}
            alt={item.name}
            onOpen={onOpenPreview}
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
            <div className="min-w-0 max-w-[80%] rounded-lg border border-white/10 bg-[hsl(var(--shadow)/0.55)] px-3 py-2 text-white shadow-[0_12px_30px_hsl(var(--shadow)/0.28)] backdrop-blur-md sm:max-w-[72%]">
              <div className="truncate text-[10px] font-semibold uppercase tracking-[0.14em] text-white/68">
                {scriptTypeLabel}
              </div>
              <div className="mt-1 truncate text-sm font-semibold leading-tight">{author}</div>
            </div>
            <TradingViewLibraryResultBadges
              importedItem={importedItem}
              isImported={isImported}
              isChecking={isChecking}
            />
          </div>
        </div>

        <div className="flex flex-1 flex-col p-3 sm:p-4">
          <div className="min-w-0">
            <div className="line-clamp-2 min-h-[2.75rem] text-base font-semibold leading-[1.35] text-foreground">
              {item.name}
            </div>

            <TradingViewLibraryResultStats item={item} />

            {item.description ? (
              <p className="mt-3 line-clamp-2 min-h-[3rem] text-sm leading-6 text-muted-foreground">
                {item.description}
              </p>
            ) : (
              <p className="mt-3 min-h-[3rem] text-sm leading-6 text-muted-foreground">
                No description preview.
              </p>
            )}

            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-y border-border/60 py-2 text-[11px] text-muted-foreground">
              <span>
                Created <span className="font-semibold text-foreground">{formatDate(item.source_created_at)}</span>
              </span>
              <span>
                Updated{' '}
                <span className="font-semibold text-foreground">
                  {formatDate(item.source_updated_at || item.source_created_at)}
                </span>
              </span>
            </div>
          </div>

          <div className="mt-auto pt-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  importedScriptId
                    ? void onOpenScriptInStudio(importedScriptId)
                    : void onImport(item, 'studio')
                }
                disabled={isImporting}
                className="w-full min-w-0"
              >
                {isImporting && importMode === 'studio' ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Eye size={14} />
                )}
                {isImported
                  ? 'Open in Studio'
                  : importMode === 'studio'
                    ? 'Importing'
                    : 'Open in Studio'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void openComments()}
                disabled={commentsBusy || isImporting}
                title={isImported ? 'Open saved TradingView comments' : 'Save in DB and open comments'}
                aria-label={`Open comments for ${item.name}`}
                className="px-3"
              >
                {commentsBusy ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <MessageSquare size={14} />
                )}
                {formatCount(visibleCommentsCount)}
              </Button>
              <a
                href={item.detail_url}
                target="_blank"
                rel="noreferrer"
                className={resultActionLinkClassName}
                title="Open TradingView page"
                aria-label={`Open TradingView page for ${item.name}`}
              >
                <ExternalLink size={14} />
              </a>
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

function resolveTradingViewPreviewSource(item: TradingViewSearchItem) {
  if (item.preview_image_url) return item.preview_image_url

  const raw = item.raw_search_item
  const image = raw.image
  if (image && typeof image === 'object' && !Array.isArray(image)) {
    const imageRecord = image as Record<string, unknown>
    const direct =
      stringValue(imageRecord.big) ??
      stringValue(imageRecord.crop) ??
      stringValue(imageRecord.middle) ??
      stringValue(imageRecord.mid) ??
      stringValue(imageRecord.middle_webp) ??
      stringValue(imageRecord.thumb)
    if (direct) return direct
  }

  if (typeof image === 'string') return resolveTradingViewImageId(image)
  return resolveTradingViewImageId(stringValue(raw.image_url) ?? stringValue(raw.id))
}

function stringValue(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function resolveTradingViewImageId(value: string | null) {
  if (!value) return null
  if (/^https?:\/\//i.test(value)) return value
  if (value.startsWith('/')) return `https://www.tradingview.com${value}`
  const id = value.trim()
  const prefix = id[0]?.toLowerCase()
  if (!prefix || !/^[a-z0-9]$/i.test(prefix)) return null
  return `https://s3.tradingview.com/${prefix}/${id}_big.png`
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
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
      {isImported ? (
        <span
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[hsl(var(--primary)/0.32)] bg-[hsl(var(--primary)/0.18)] text-[11px] font-bold text-[hsl(var(--primary)/0.98)] shadow-[0_10px_24px_hsl(var(--shadow)/0.2)] backdrop-blur-md"
          title="Saved in DB"
        >
          S
        </span>
      ) : null}
      {importedItem?.engine_debug_required ? (
        <span
          className="rounded-full border border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.14)] px-3 py-1 text-[11px] font-medium text-destructive shadow-[0_10px_24px_hsl(var(--shadow)/0.2)] backdrop-blur-md"
          title={importedItem.engine_last_error ?? 'Saved import still needs engine debugging.'}
        >
          Engine issue
        </span>
      ) : null}
      {isImported && isChecking ? (
        <span className="rounded-full border border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.14)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.95)] shadow-[0_10px_24px_hsl(var(--shadow)/0.2)] backdrop-blur-md">
          Checking...
        </span>
      ) : null}
    </div>
  )
}

function TradingViewLibraryResultStats({ item }: { item: TradingViewSearchItem }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
      <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-2 py-1">
        <Heart size={11} className="fill-[hsl(var(--tv-red)/0.10)] text-[hsl(var(--tv-red)/0.58)]" />
        {formatCount(item.likes_count)}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-2 py-1">
        <MessageSquare size={11} className="text-[hsl(var(--primary)/0.86)]" />
        {formatCount(item.comments_count)}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-2 py-1">
        <Eye size={11} className="text-[hsl(var(--tv-blue)/0.86)]" />
        {formatCount(item.views_count)}
      </span>
    </div>
  )
}
