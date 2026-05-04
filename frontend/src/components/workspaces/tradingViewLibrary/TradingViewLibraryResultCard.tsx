import {
  Download,
  ExternalLink,
  Eye,
  Heart,
  MessageSquare,
  RefreshCw,
} from 'lucide-react'
import type {
  TradingViewImportedScript,
  TradingViewSearchItem,
} from '../../../lib/api'
import Button from '../../ui/Button'
import {
  formatCount,
  formatDate,
  isCompileCheckActive,
  type ImportActionMode,
  type TradingViewImportingState,
} from './tradingViewLibraryModel'
import { TradingViewPreviewImage } from './TradingViewPreviewImage'

interface TradingViewLibraryResultCardProps {
  item: TradingViewSearchItem
  importedItem: TradingViewImportedScript | null
  importingState: TradingViewImportingState
  onImport: (item: TradingViewSearchItem, mode: ImportActionMode) => Promise<unknown> | void
  onOpenScriptInStudio: (scriptId: string) => Promise<unknown> | void
  onOpenPreview: (src: string, alt: string) => void
}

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

  return (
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
              item={item}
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

          <div className="mt-5 flex flex-wrap justify-start gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void onImport(item, 'library')}
              disabled={isImporting}
            >
              {isImporting ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Download size={14} />
              )}
              {importMode === 'library'
                ? isImported
                  ? 'Refreshing import'
                  : 'Importing'
                : isImported
                  ? 'Refresh import'
                  : 'Import'}
            </Button>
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
              ) : isImported ? (
                <Eye size={14} />
              ) : (
                <Download size={14} />
              )}
              {isImported
                ? 'Open in Studio'
                : importMode === 'studio'
                  ? 'Importing to Studio'
                  : 'Import to Studio'}
            </Button>
          </div>
        </div>
      </div>
    </article>
  )
}

function TradingViewLibraryResultBadges({
  item,
  importedItem,
  isImported,
  isChecking,
}: {
  item: TradingViewSearchItem
  importedItem: TradingViewImportedScript | null
  isImported: boolean
  isChecking: boolean
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {isImported ? (
        <span className="rounded-full border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.88)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.92)]">
          Saved in DB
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
      <a
        href={item.detail_url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 rounded-full border border-border/75 px-3 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
      >
        Open page
        <ExternalLink size={12} />
      </a>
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
