import { Plus, X } from 'lucide-react'
import type { TelegramMessageTemplateButton } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'

type TelegramTemplateButtonsEditorProps = {
  buttons: TelegramMessageTemplateButton[]
  warning: string | null
  labels: {
    title: string
    add: string
    labelPlaceholder: string
    remove: string
    empty: string
  }
  onAdd: () => void
  onRemove: (index: number) => void
  onUpdate: (index: number, patch: Partial<TelegramMessageTemplateButton>) => void
}

export default function TelegramTemplateButtonsEditor({
  buttons,
  warning,
  labels,
  onAdd,
  onRemove,
  onUpdate,
}: TelegramTemplateButtonsEditorProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase text-muted-foreground">{labels.title}</div>
        <Button variant="secondary" size="sm" onClick={onAdd}>
          <Plus size={14} />
          {labels.add}
        </Button>
      </div>

      {buttons.length ? (
        <div className="space-y-2">
          {buttons.map((button, index) => (
            <div
              key={index}
              className="grid gap-2 rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] p-3 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)_auto]"
            >
              <Input
                value={button.label}
                onChange={(event) => onUpdate(index, { label: event.target.value })}
                placeholder={labels.labelPlaceholder}
                size="sm"
              />
              <Input
                value={button.url}
                onChange={(event) => onUpdate(index, { url: event.target.value })}
                placeholder="https://..."
                size="sm"
              />
              <Button variant="ghost" size="sm" onClick={() => onRemove(index)} title={labels.remove}>
                <X size={14} />
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-[14px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-4 text-xs text-muted-foreground">
          {labels.empty}
        </div>
      )}

      {warning ? (
        <div className="rounded-[14px] border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs leading-5 text-amber-100">
          {warning}
        </div>
      ) : null}
    </div>
  )
}
