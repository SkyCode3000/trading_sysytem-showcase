import { PlayCircle, TerminalSquare } from 'lucide-react'
import Button from '../../ui/Button'
import Select from '../../ui/Select'
import Textarea from '../../ui/Textarea'
import {
  TelegramPreviewErrorBox,
  TelegramPreviewJsonBlock,
  TelegramPreviewRow,
} from './TelegramControlPreviewLabBlocks'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlInboundPreviewSection({
  controller,
}: {
  controller: TelegramSettingsController
}) {
  return (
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
        <TelegramPreviewErrorBox message={controller.inboundPreviewError} />
      ) : null}

      {controller.inboundPreview ? (
        <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
          <TelegramPreviewRow label="Kind" value={controller.inboundPreview.kind} />
          <TelegramPreviewRow
            label="Capability"
            value={controller.inboundPreview.command?.capability_id ?? 'none'}
          />
          <TelegramPreviewRow
            label="Status"
            value={controller.inboundPreview.command?.status ?? 'previewed'}
          />
          {controller.inboundPreview.voice?.transcription ? (
            <TelegramPreviewJsonBlock
              label="Voice transcript"
              value={controller.inboundPreview.voice.transcription}
            />
          ) : null}
          <div className="max-h-40 overflow-y-auto border-t border-border/50 pt-2 text-muted-foreground">
            {controller.inboundPreview.reply_text ?? controller.inboundPreview.text ?? 'No reply'}
          </div>
        </div>
      ) : null}
    </div>
  )
}
