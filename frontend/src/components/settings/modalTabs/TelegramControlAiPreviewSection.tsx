import { PlayCircle, Sparkles } from 'lucide-react'
import Button from '../../ui/Button'
import Textarea from '../../ui/Textarea'
import { StatusPill } from '../SettingsModalLayout'
import {
  TelegramPreviewErrorBox,
  TelegramPreviewRow,
} from './TelegramControlPreviewLabBlocks'
import type { TelegramSettingsController } from './telegramSettingsController'

export function TelegramControlAiPreviewSection({
  controller,
}: {
  controller: TelegramSettingsController
}) {
  return (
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
        <TelegramPreviewErrorBox message={controller.aiPreviewError} />
      ) : null}

      {controller.aiPreview ? (
        <div className="mt-3 space-y-2 rounded-[12px] border border-border/60 bg-background/25 px-3 py-2 text-xs leading-5">
          <TelegramPreviewRow label="Source" value={controller.aiPreview.source} />
          <TelegramPreviewRow label="Mode" value={controller.aiPreview.intent.mode} />
          <TelegramPreviewRow
            label="Capability"
            value={controller.aiPreview.intent.proposed_capability_id ?? 'answer only'}
          />
          <TelegramPreviewRow
            label="Confirm"
            value={controller.aiPreview.intent.requires_confirmation ? 'required' : 'not required'}
          />
          <div className="border-t border-border/50 pt-2 text-muted-foreground">
            {controller.aiPreview.intent.answer ?? controller.aiPreview.intent.redacted_preview}
          </div>
        </div>
      ) : null}
    </div>
  )
}
