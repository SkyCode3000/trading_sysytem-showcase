import { PlayCircle, Sparkles, TerminalSquare } from 'lucide-react'
import Button from '../../ui/Button'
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
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <TerminalSquare size={15} className="text-primary" />
          Command preview
        </div>

        <Textarea
          value={controller.inboundPreviewText}
          onChange={(event) => controller.setInboundPreviewText(event.target.value)}
          rows={3}
          className="mt-3 resize-none font-mono text-xs"
        />

        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => void controller.handlePreviewTelegramInbound()}
          disabled={controller.previewingInbound || !controller.canPreviewInbound}
        >
          <PlayCircle size={13} />
          {controller.previewingInbound ? 'Previewing...' : 'Preview command'}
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
            <div className="max-h-40 overflow-y-auto border-t border-border/50 pt-2 text-muted-foreground">
              {controller.inboundPreview.reply_text ?? controller.inboundPreview.text ?? 'No reply'}
            </div>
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
