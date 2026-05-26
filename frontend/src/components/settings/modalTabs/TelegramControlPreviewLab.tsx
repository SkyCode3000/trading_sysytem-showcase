import { BrainCircuit, History, PlayCircle, RefreshCw, Sparkles, TerminalSquare } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import Textarea from '../../ui/Textarea'
import { StatusPill } from '../SettingsModalLayout'
import type { TelegramSettingsController } from './telegramSettingsController'

type TelegramControlPreviewLabProps = {
  controller: TelegramSettingsController
}

export default function TelegramControlPreviewLab({ controller }: TelegramControlPreviewLabProps) {
  return (
    <div className="space-y-4">
      <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Sparkles size={15} className="text-primary" />
            AI preview
          </div>
          <StatusPill
            active={controller.personalReady || controller.fallbackReady}
            activeLabel="Bot ready"
            inactiveLabel="Bot missing"
          />
        </div>

        <Textarea
          value={controller.aiPreviewText}
          onChange={(event) => controller.setAiPreviewText(event.target.value)}
          rows={4}
          className="mt-3 resize-none"
        />

        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => void controller.handlePreviewTelegramAi()}
          disabled={controller.previewingAi || !controller.canPreviewAi}
        >
          <PlayCircle size={13} />
          {controller.previewingAi ? 'Previewing...' : 'Preview AI'}
        </Button>

        {controller.aiPreviewError ? (
          <ErrorBox message={controller.aiPreviewError} />
        ) : null}

        {controller.aiPreview ? (
          <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
            <PreviewRow label="Source" value={controller.aiPreview.source} />
            <PreviewRow label="Mode" value={controller.aiPreview.intent.mode} />
            <PreviewRow
              label="Capability"
              value={controller.aiPreview.intent.proposed_capability_id ?? 'answer only'}
            />
            <PreviewRow
              label="Confirm"
              value={controller.aiPreview.intent.requires_confirmation ? 'required' : 'not required'}
            />
            <div className="border-t border-border/50 pt-2 text-muted-foreground">
              {controller.aiPreview.intent.answer ?? controller.aiPreview.intent.redacted_preview}
            </div>
          </div>
        ) : null}
      </div>

      <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <BrainCircuit size={15} className="text-primary" />
            AI Gateway runs
          </div>
          <Button
            type="button"
            variant="subtle"
            size="xs"
            onClick={() => void controller.refreshAiRuns()}
            disabled={controller.loadingAiRuns}
          >
            <RefreshCw size={12} />
            {controller.loadingAiRuns ? 'Loading...' : 'Refresh'}
          </Button>
        </div>

        {controller.aiRunsError ? <ErrorBox message={controller.aiRunsError} /> : null}

        <div className="mt-3 grid gap-2 md:grid-cols-3">
          <Select
            value={controller.aiRunStatusFilter}
            onChange={(event) => controller.setAiRunStatusFilter(event.target.value)}
            aria-label="AI run status filter"
          >
            <option value="all">All statuses</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
            <option value="refused">Refused</option>
          </Select>
          <Select
            value={controller.aiRunSourceFilter}
            onChange={(event) => controller.setAiRunSourceFilter(event.target.value)}
            aria-label="AI run source filter"
          >
            <option value="all">All sources</option>
            <option value="ai_gateway">AI Gateway</option>
            <option value="local_fallback">Local fallback</option>
            <option value="telegram_control_policy">Policy</option>
          </Select>
          <Select
            value={controller.aiRunProviderFilter}
            onChange={(event) => controller.setAiRunProviderFilter(event.target.value)}
            aria-label="AI run provider filter"
          >
            <option value="all">All providers</option>
            <option value="openrouter">OpenRouter</option>
            <option value="local_rule_engine">Local rule engine</option>
            <option value="policy">Policy</option>
          </Select>
        </div>

        <div className="mt-3 space-y-2">
          {controller.aiRuns.length === 0 && !controller.loadingAiRuns ? (
            <div className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
              No Telegram Control AI runs yet.
            </div>
          ) : null}
          {controller.aiRuns.slice(0, 8).map((run) => (
            <div
              key={run.id}
              className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-mono text-foreground">
                  {run.intent_mode ?? run.task}
                </span>
                <span className="shrink-0 text-muted-foreground">{run.status}</span>
              </div>
              <div className="mt-1 grid gap-x-3 gap-y-1 text-muted-foreground md:grid-cols-2">
                <span className="truncate">provider: {run.provider}</span>
                <span className="truncate">source: {run.source}</span>
                <span className="truncate">model: {run.model ?? 'none'}</span>
                <span className="truncate">latency: {formatLatency(run.latency_ms)}</span>
                <span className="truncate">capability: {run.proposed_capability_id ?? 'answer only'}</span>
                <span className="truncate">created: {formatDate(run.created_at)}</span>
              </div>
              {run.error ? (
                <div className="mt-2 border-t border-border/50 pt-2 text-[hsl(var(--tv-red))]">
                  {run.error}
                </div>
              ) : null}
              {run.redacted_preview ? (
                <div className="mt-2 max-h-20 overflow-y-auto border-t border-border/50 pt-2 text-muted-foreground">
                  {run.redacted_preview}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <TerminalSquare size={15} className="text-primary" />
          Command preview
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-[180px_minmax(0,1fr)]">
          <Select
            value={controller.inboundPreviewKind}
            onChange={(event) =>
              controller.setInboundPreviewKind(event.target.value as 'text' | 'voice' | 'callback')
            }
            aria-label="Inbound preview kind"
          >
            <option value="text">Text command</option>
            <option value="voice">Voice transcript</option>
            <option value="callback">Callback data</option>
          </Select>
          <Textarea
            value={controller.inboundPreviewText}
            onChange={(event) => controller.setInboundPreviewText(event.target.value)}
            rows={3}
            className="resize-none font-mono text-xs"
          />
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => void controller.handlePreviewTelegramInbound()}
          disabled={controller.previewingInbound || !controller.canPreviewInbound}
        >
          <PlayCircle size={13} />
          {controller.previewingInbound ? 'Previewing...' : 'Preview input'}
        </Button>

        {controller.inboundPreviewError ? (
          <ErrorBox message={controller.inboundPreviewError} />
        ) : null}

        {controller.inboundPreview ? (
          <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
            <PreviewRow label="Kind" value={controller.inboundPreview.kind} />
            <PreviewRow
              label="Capability"
              value={controller.inboundPreview.command?.capability_id ?? 'none'}
            />
            <PreviewRow
              label="Status"
              value={controller.inboundPreview.command?.status ?? 'previewed'}
            />
            {controller.inboundPreview.voice?.transcription ? (
              <JsonBlock label="Voice transcript" value={controller.inboundPreview.voice.transcription} />
            ) : null}
            <div className="max-h-40 overflow-y-auto border-t border-border/50 pt-2 text-muted-foreground">
              {controller.inboundPreview.reply_text ?? controller.inboundPreview.text ?? 'No reply'}
            </div>
          </div>
        ) : null}
      </div>

      <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.14)] p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <History size={15} className="text-primary" />
            Recent inbound audit
          </div>
          <Button
            type="button"
            variant="subtle"
            size="xs"
            onClick={() => void controller.refreshInboundEvents()}
            disabled={controller.loadingInboundEvents}
          >
            <RefreshCw size={12} />
            {controller.loadingInboundEvents ? 'Loading...' : 'Refresh'}
          </Button>
        </div>

        {controller.inboundEventsError ? (
          <ErrorBox message={controller.inboundEventsError} />
        ) : null}

        <div className="mt-3 grid gap-2 md:grid-cols-[1fr_1fr_minmax(0,1.4fr)]">
          <Select
            value={controller.inboundEventStatusFilter}
            onChange={(event) => controller.setInboundEventStatusFilter(event.target.value)}
            aria-label="Inbound status filter"
          >
            <option value="all">All statuses</option>
            <option value="queued">Queued</option>
            <option value="processed">Processed</option>
            <option value="processing">Processing</option>
            <option value="failed">Failed</option>
            <option value="queue_full">Queue full</option>
            <option value="rate_limited">Rate limited</option>
            <option value="duplicate_processing">Duplicate processing</option>
            <option value="disabled">Disabled</option>
            <option value="unlinked">Unlinked</option>
          </Select>
          <Select
            value={controller.inboundEventKindFilter}
            onChange={(event) => controller.setInboundEventKindFilter(event.target.value)}
            aria-label="Inbound kind filter"
          >
            <option value="all">All kinds</option>
            <option value="text">Text</option>
            <option value="voice">Voice</option>
            <option value="callback">Callback</option>
            <option value="ignored">Ignored</option>
          </Select>
          <Input
            value={controller.inboundEventChatFilter}
            onChange={(event) => controller.setInboundEventChatFilter(event.target.value)}
            placeholder="Chat id"
            aria-label="Inbound chat filter"
          />
        </div>

        <div className="mt-3 space-y-2">
          {controller.inboundEvents.length === 0 && !controller.loadingInboundEvents ? (
            <div className="rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
              No Telegram Control inbound events yet.
            </div>
          ) : null}
          {controller.inboundEvents.slice(0, 8).map((event) => (
            <button
              type="button"
              key={event.id}
              className={`w-full rounded-[12px] border px-3 py-2 text-left text-xs leading-5 transition-colors ${
                controller.selectedInboundEventId === event.id
                  ? 'border-primary/45 bg-primary/10'
                  : 'border-border/60 bg-background/25 hover:border-primary/35'
              }`}
              onClick={() => void controller.loadInboundEventDetail(event.id)}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-foreground">{event.event_kind}</span>
                <span className="text-muted-foreground">{event.status}</span>
              </div>
              <div className="mt-1 truncate text-muted-foreground">
                {event.text_preview ?? event.error_message ?? event.chat_id ?? event.id}
              </div>
            </button>
          ))}
        </div>

        {controller.inboundEventDetailError ? (
          <ErrorBox message={controller.inboundEventDetailError} />
        ) : null}

        {controller.loadingInboundEventDetail ? (
          <div className="mt-3 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs text-muted-foreground">
            Loading event detail...
          </div>
        ) : null}

        {controller.inboundEventDetail ? (
          <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
            <PreviewRow label="Event" value={controller.inboundEventDetail.id} />
            <PreviewRow label="Chat" value={controller.inboundEventDetail.chat_id ?? 'none'} />
            <PreviewRow label="Update" value={String(controller.inboundEventDetail.update_id)} />
            <PreviewRow label="Updated" value={formatDate(controller.inboundEventDetail.updated_at)} />
            {controller.inboundEventDetail.error_message ? (
              <div className="border-t border-border/50 pt-2 text-[hsl(var(--tv-red))]">
                {controller.inboundEventDetail.error_message}
              </div>
            ) : null}
            <JsonBlock label="Payload" value={controller.inboundEventDetail.payload_preview} />
            <JsonBlock label="Command" value={controller.inboundEventDetail.command_preview} />
            <JsonBlock label="AI" value={controller.inboundEventDetail.ai_preview} />
            <JsonBlock label="Voice" value={controller.inboundEventDetail.voice_preview} />
          </div>
        ) : null}
      </div>
    </div>
  )
}

function PreviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate font-mono text-foreground">{value}</span>
    </div>
  )
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs leading-5 text-[hsl(var(--tv-red))]">
      {message}
    </div>
  )
}

function JsonBlock({ label, value }: { label: string; value?: Record<string, unknown> | null }) {
  if (!value) return null
  return (
    <details className="rounded-[10px] border border-border/50 bg-background/30 px-2 py-1">
      <summary className="cursor-pointer text-muted-foreground">{label}</summary>
      <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-foreground">
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  )
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

function formatLatency(value?: number | null) {
  return typeof value === 'number' ? `${value} ms` : 'none'
}
