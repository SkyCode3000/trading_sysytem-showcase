import {
  Bold,
  Braces,
  Code2,
  Italic,
  Link2,
  Shield,
  SmilePlus,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type TranslationKey } from '../../../i18n'
import Button from '../../ui/Button'
import type {
  TelegramTemplateFormatCommand,
  TelegramTemplateParseMode,
} from './TelegramTemplateEditorModel'

type TelegramTemplateEditorToolbarProps = {
  parseMode: TelegramTemplateParseMode
  onFormat: (command: TelegramTemplateFormatCommand) => void
  onInsertEmoji: (emoji: string) => void
}

const FORMAT_ACTIONS: Array<{
  command: TelegramTemplateFormatCommand
  icon: LucideIcon
  labelKey: TranslationKey
}> = [
  { command: 'bold', icon: Bold, labelKey: 'settings.telegram.templates.format.bold' },
  { command: 'italic', icon: Italic, labelKey: 'settings.telegram.templates.format.italic' },
  { command: 'underline', icon: Underline, labelKey: 'settings.telegram.templates.format.underline' },
  { command: 'strike', icon: Strikethrough, labelKey: 'settings.telegram.templates.format.strike' },
  { command: 'spoiler', icon: Shield, labelKey: 'settings.telegram.templates.format.spoiler' },
  { command: 'code', icon: Code2, labelKey: 'settings.telegram.templates.format.code' },
  { command: 'pre', icon: Braces, labelKey: 'settings.telegram.templates.format.pre' },
  { command: 'link', icon: Link2, labelKey: 'settings.telegram.templates.format.link' },
]

const EMOJI_GROUPS = [
  {
    label: 'Signals',
    items: [0x1f4c8, 0x1f4c9, 0x1f680, 0x1f525, 0x26a1, 0x2705, 0x26a0, 0x1f6a8, 0x1f3af, 0x1f4a1, 0x1f50e, 0x1f4cc],
  },
  {
    label: 'Trading',
    items: [0x1f48e, 0x1f3c6, 0x1f6e1, 0x1f512, 0x1f7e2, 0x1f534, 0x1f535, 0x26ab, 0x2b06, 0x2b07, 0x2197, 0x2198],
  },
  {
    label: 'Finance',
    items: [0x1f4b0, 0x1f4b5, 0x1f4b8, 0x1f4b3, 0x1f9fe, 0x1fa99, 0x1f3e6, 0x1f4bc, 0x2696, 0x1f4ca, 0x1f4cb, 0x1f4dd],
  },
  {
    label: 'Time',
    items: [0x23f0, 0x23f1, 0x23f2, 0x231b, 0x23f3, 0x1f552, 0x1f4c5, 0x1f4c6, 0x1f305, 0x1f307, 0x1f504, 0x1f501],
  },
  {
    label: 'Risk',
    items: [0x1f6d1, 0x26d4, 0x274c, 0x2757, 0x2753, 0x1f6a7, 0x1f9ef, 0x1f4a3, 0x1f6a9, 0x1f513, 0x1f4a2, 0x1f4a5],
  },
  {
    label: 'Faces',
    items: [0x1f600, 0x1f642, 0x1f60a, 0x1f609, 0x1f60e, 0x1f914, 0x1f928, 0x1f610, 0x1f62c, 0x1f633, 0x1f62e, 0x1f634],
  },
  {
    label: 'Tone',
    items: [0x1f44d, 0x1f44c, 0x1f64c, 0x1f91d, 0x1f440, 0x1f9ed, 0x1f9e0, 0x1f60e, 0x1f914, 0x1f610, 0x1f4ac, 0x2728],
  },
] as const

export default function TelegramTemplateEditorToolbar({
  parseMode,
  onFormat,
  onInsertEmoji,
}: TelegramTemplateEditorToolbarProps) {
  const { t } = useI18n()
  const emojiPanelRef = useRef<HTMLDivElement | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)

  useEffect(() => {
    if (!emojiOpen) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && emojiPanelRef.current?.contains(target)) return
      setEmojiOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEmojiOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [emojiOpen])

  const handleFormat = (command: TelegramTemplateFormatCommand) => {
    setEmojiOpen(false)
    onFormat(command)
  }

  const handleEmoji = (emoji: string) => {
    setEmojiOpen(false)
    onInsertEmoji(emoji)
  }

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-border/60 bg-[hsl(var(--surface-soft)/0.38)] px-2 py-2">
      {FORMAT_ACTIONS.map((action) => {
        const Icon = action.icon
        return (
          <Button
            key={action.command}
            variant="ghost"
            size="xs"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => handleFormat(action.command)}
            title={t(action.labelKey)}
            className="h-8 w-8 px-0"
          >
            <Icon size={14} />
          </Button>
        )
      })}
      <div ref={emojiPanelRef} className="relative">
        <Button
          variant="ghost"
          size="xs"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setEmojiOpen((open) => !open)}
          title="Emoji"
          className="h-8 w-8 px-0"
        >
          <SmilePlus size={14} />
        </Button>
        {emojiOpen ? <EmojiPanel onInsertEmoji={handleEmoji} /> : null}
      </div>
      <div className="ml-auto px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {parseMode === 'plain' ? t('settings.telegram.templates.format.plainHint') : parseMode.toUpperCase()}
      </div>
    </div>
  )
}

function EmojiPanel({ onInsertEmoji }: { onInsertEmoji: (emoji: string) => void }) {
  return (
    <div className="absolute left-0 top-9 z-30 max-h-[min(420px,calc(100dvh-6rem))] w-[min(270px,calc(100vw-2rem))] overflow-y-auto rounded-[14px] border border-border/70 bg-[hsl(var(--surface)/0.98)] p-3 shadow-[0_18px_42px_hsl(var(--shadow)/0.28)]">
      {EMOJI_GROUPS.map((group) => (
        <div key={group.label} className="mb-3 last:mb-0">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {group.label}
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {group.items.map((codePoint) => {
              const emoji = String.fromCodePoint(codePoint)
              return (
                <button
                  key={`${group.label}-${codePoint}`}
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onInsertEmoji(emoji)}
                  className="grid h-8 w-8 place-items-center rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] text-lg leading-none transition hover:border-foreground/25 hover:bg-[hsl(var(--surface-soft)/0.64)]"
                  title={emoji}
                >
                  {emoji}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
