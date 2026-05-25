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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type RefObject,
  type UIEvent,
} from 'react'
import { useI18n, type TranslationKey } from '../../../i18n'
import type { TelegramTemplateMacro } from '../../../lib/api'
import Button from '../../ui/Button'
import { Field } from '../SettingsModalLayout'

type ParseMode = 'plain' | 'markdown' | 'html'
type FormatCommand = 'bold' | 'italic' | 'underline' | 'strike' | 'spoiler' | 'code' | 'pre' | 'link'

type TelegramTemplateEditorProps = {
  value: string
  parseMode: string
  macros: TelegramTemplateMacro[]
  textareaRef: RefObject<HTMLTextAreaElement>
  onValueChange: (value: string) => void
  onParseModeChange: (value: string) => void
  onInsertMacro: (key: string) => void
}

const FORMAT_ACTIONS: Array<{
  command: FormatCommand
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
    items: [
      0x1f4c8,
      0x1f4c9,
      0x1f680,
      0x1f525,
      0x26a1,
      0x2705,
      0x26a0,
      0x1f6a8,
      0x1f3af,
      0x1f4a1,
      0x1f50e,
      0x1f4cc,
    ],
  },
  {
    label: 'Trading',
    items: [
      0x1f4b0,
      0x1f4b5,
      0x1f48e,
      0x1f3c6,
      0x1f6e1,
      0x1f512,
      0x23f1,
      0x1f552,
      0x1f7e2,
      0x1f534,
      0x1f535,
      0x26ab,
    ],
  },
  {
    label: 'Tone',
    items: [
      0x1f44d,
      0x1f44c,
      0x1f64c,
      0x1f91d,
      0x1f440,
      0x1f9ed,
      0x1f9e0,
      0x1f60e,
      0x1f914,
      0x1f610,
      0x1f4ac,
      0x2728,
    ],
  },
] as const

const TELEGRAM_CUSTOM_EMOJI_PRESETS = [
  {
    label: 'Telegram docs',
    emojiId: '5368324170671202286',
    fallback: '👍',
  },
] as const

export default function TelegramTemplateEditor({
  value,
  parseMode,
  macros,
  textareaRef,
  onValueChange,
  onParseModeChange,
  onInsertMacro,
}: TelegramTemplateEditorProps) {
  const { t } = useI18n()
  const overlayRef = useRef<HTMLPreElement | null>(null)
  const emojiPanelRef = useRef<HTMLDivElement | null>(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [customEmojiId, setCustomEmojiId] = useState('')
  const [customEmojiFallback, setCustomEmojiFallback] = useState('🙂')
  const normalizedMode = normalizeParseMode(parseMode)
  const highlighted = useMemo(() => highlightTelegramTemplate(value, normalizedMode), [value, normalizedMode])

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

  const handleScroll = useCallback((event: UIEvent<HTMLTextAreaElement>) => {
    if (overlayRef.current) {
      overlayRef.current.style.transform = `translateY(-${event.currentTarget.scrollTop}px)`
    }
  }, [])

  const collapseSelectionOnBlur = useCallback((event: FocusEvent<HTMLTextAreaElement>) => {
    const input = event.currentTarget
    window.requestAnimationFrame(() => {
      if (document.activeElement !== input) {
        const caret = input.selectionEnd
        input.setSelectionRange(caret, caret)
      }
    })
  }, [])

  const applyFormat = (command: FormatCommand) => {
    setEmojiOpen(false)
    const input = textareaRef.current
    const nextMode = normalizedMode === 'plain' ? 'markdown' : normalizedMode
    if (nextMode !== normalizedMode) onParseModeChange(nextMode)

    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const formatted = formatRange(command, nextMode, value, start, end)
    onValueChange(formatted.value)

    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(formatted.selectionStart, formatted.selectionEnd)
    })
  }

  const insertEmoji = (emoji: string) => {
    const input = textareaRef.current
    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const next = insertTextAtRange(value, start, end, emoji)
    onValueChange(next.value)
    setEmojiOpen(false)
    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  const insertCustomEmoji = () => {
    const markup = telegramCustomEmojiMarkup(customEmojiId, customEmojiFallback)
    if (!markup) return
    insertCustomEmojiMarkup(markup)
  }

  const insertCustomEmojiMarkup = (markup: string) => {
    if (normalizedMode !== 'html') onParseModeChange('html')
    const input = textareaRef.current
    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const next = insertTextAtRange(value, start, end, markup)
    onValueChange(next.value)
    setEmojiOpen(false)
    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(next.selectionStart, next.selectionEnd)
    })
  }

  return (
    <Field label={t('settings.telegram.templates.body')}>
      <div className="overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]">
        <div className="flex flex-wrap items-center gap-1 border-b border-border/60 bg-[hsl(var(--surface-soft)/0.38)] px-2 py-2">
          {FORMAT_ACTIONS.map((action) => {
            const Icon = action.icon
            return (
              <Button
                key={action.command}
                variant="ghost"
                size="xs"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applyFormat(action.command)}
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
            {emojiOpen ? (
              <div className="absolute left-0 top-9 z-30 max-h-[520px] w-[300px] overflow-y-auto rounded-[14px] border border-border/70 bg-[hsl(var(--surface)/0.98)] p-3 shadow-[0_18px_42px_hsl(var(--shadow)/0.28)]">
                <div className="mb-3 rounded-[12px] border border-primary/20 bg-[hsl(var(--primary)/0.08)] p-2.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[hsl(var(--primary))]">
                      Telegram custom
                    </div>
                    <div className="rounded-full border border-primary/20 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary))]">
                      HTML
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TELEGRAM_CUSTOM_EMOJI_PRESETS.map((item) => {
                      const markup = telegramCustomEmojiMarkup(item.emojiId, item.fallback)
                      return (
                        <button
                          key={item.emojiId}
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            if (markup) insertCustomEmojiMarkup(markup)
                          }}
                          className="grid h-9 place-items-center rounded-lg border border-primary/20 bg-[hsl(var(--surface-soft)/0.42)] text-lg leading-none transition hover:border-primary/40 hover:bg-[hsl(var(--primary)/0.12)]"
                          title={`${item.label}: ${item.emojiId}`}
                        >
                          {item.fallback}
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-2 text-[11px] leading-4 text-muted-foreground">
                    Telegram does not expose a full public custom emoji catalog; paste known emoji-id below.
                  </div>
                </div>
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
                            onClick={() => insertEmoji(emoji)}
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
                <div className="mt-3 border-t border-border/60 pt-3">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Custom Telegram emoji
                  </div>
                  <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-2">
                    <input
                      value={customEmojiFallback}
                      onChange={(event) => setCustomEmojiFallback(event.target.value)}
                      onMouseDown={(event) => event.stopPropagation()}
                      maxLength={4}
                      className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-2 text-center text-lg outline-none focus:border-primary/45"
                      aria-label="Custom emoji fallback"
                    />
                    <input
                      value={customEmojiId}
                      onChange={(event) => setCustomEmojiId(event.target.value.replace(/[^\d]/g, ''))}
                      onMouseDown={(event) => event.stopPropagation()}
                      placeholder="emoji-id"
                      className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-2 text-xs outline-none focus:border-primary/45"
                      aria-label="Telegram custom emoji id"
                    />
                  </div>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={insertCustomEmoji}
                    disabled={!telegramCustomEmojiMarkup(customEmojiId, customEmojiFallback)}
                    className="mt-2 h-8 w-full rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 text-xs font-semibold text-foreground transition hover:border-foreground/25 hover:bg-[hsl(var(--surface-soft)/0.68)] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Insert custom emoji
                  </button>
                  <div className="mt-2 text-[11px] leading-4 text-muted-foreground">
                    Inserts Telegram HTML: &lt;tg-emoji emoji-id=&quot;...&quot;&gt;fallback&lt;/tg-emoji&gt;.
                  </div>
                </div>
              </div>
            ) : null}
          </div>
          <div className="ml-auto px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            {normalizedMode === 'plain'
              ? t('settings.telegram.templates.format.plainHint')
              : normalizedMode.toUpperCase()}
          </div>
        </div>

        <div className="relative overflow-hidden bg-[hsl(var(--surface)/0.86)]">
          <pre
            ref={overlayRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] m-0 select-none whitespace-pre-wrap break-words px-3 py-2 font-mono text-[13px] leading-5 text-foreground"
          >
            {highlighted.length ? highlighted : <span className="text-muted-foreground">...</span>}
          </pre>
          <textarea
            ref={textareaRef}
            value={value}
            rows={12}
            spellCheck={false}
            onChange={(event) => onValueChange(event.target.value)}
            onScroll={handleScroll}
            onBlur={collapseSelectionOnBlur}
            className="relative z-[2] block w-full resize-y border-0 bg-transparent px-3 py-2 font-mono text-[13px] leading-5 text-transparent caret-[hsl(var(--foreground))] opacity-100 outline-none selection:bg-[hsl(var(--primary)/0.28)]"
            style={{
              backgroundColor: 'transparent',
              color: 'transparent',
              WebkitTextFillColor: 'transparent',
              opacity: 1,
            }}
          />
        </div>

        <div className="flex flex-wrap gap-2 border-t border-border/60 bg-[hsl(var(--surface-soft)/0.26)] px-3 py-3">
          {macros.map((macro) => (
            <button
              key={macro.key}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onInsertMacro(macro.key)}
              title={`{{${macro.key}}} -> ${macro.sample}`}
              className="inline-flex items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-1.5 text-xs font-semibold text-foreground transition hover:border-foreground/25 hover:bg-[hsl(var(--surface-soft)/0.68)]"
            >
              {macro.label}
            </button>
          ))}
        </div>
      </div>
    </Field>
  )
}

function normalizeParseMode(value: string): ParseMode {
  return value === 'markdown' || value === 'html' ? value : 'plain'
}

function formatRange(command: FormatCommand, parseMode: ParseMode, value: string, start: number, end: number) {
  const selected = value.slice(start, end)
  const text = selected || defaultSelection(command)
  if (parseMode === 'html') return htmlFormat(command, value, start, end, text)
  return markdownFormat(command, value, start, end, text)
}

function markdownFormat(command: FormatCommand, value: string, start: number, end: number, text: string) {
  switch (command) {
    case 'bold':
      return toggleWrap(value, start, end, '*', '*', text)
    case 'italic':
      return toggleWrap(value, start, end, '_', '_', text)
    case 'underline':
      return toggleWrap(value, start, end, '__', '__', text)
    case 'strike':
      return toggleWrap(value, start, end, '~', '~', text)
    case 'spoiler':
      return toggleWrap(value, start, end, '||', '||', text)
    case 'code':
      return toggleWrap(value, start, end, '`', '`', text)
    case 'pre':
      return toggleWrap(value, start, end, '```\n', '\n```', text)
    case 'link':
      return linkFormat(value, start, end, `[${text}](https://example.com)`, 1, 1 + text.length)
  }
}

function htmlFormat(command: FormatCommand, value: string, start: number, end: number, text: string) {
  switch (command) {
    case 'bold':
      return toggleWrap(value, start, end, '<b>', '</b>', text)
    case 'italic':
      return toggleWrap(value, start, end, '<i>', '</i>', text)
    case 'underline':
      return toggleWrap(value, start, end, '<u>', '</u>', text)
    case 'strike':
      return toggleWrap(value, start, end, '<s>', '</s>', text)
    case 'spoiler':
      return toggleWrap(value, start, end, '<span class="tg-spoiler">', '</span>', text)
    case 'code':
      return toggleWrap(value, start, end, '<code>', '</code>', text)
    case 'pre':
      return toggleWrap(value, start, end, '<pre>', '</pre>', text)
    case 'link':
      return linkFormat(value, start, end, `<a href="https://example.com">${text}</a>`, 30, 30 + text.length)
  }
}

function toggleWrap(value: string, start: number, end: number, prefix: string, suffix: string, text: string) {
  const selected = value.slice(start, end)
  if (selected.startsWith(prefix) && selected.endsWith(suffix) && selected.length > prefix.length + suffix.length) {
    const inner = selected.slice(prefix.length, selected.length - suffix.length)
    const nextStart = start
    return {
      value: `${value.slice(0, start)}${inner}${value.slice(end)}`,
      selectionStart: nextStart,
      selectionEnd: nextStart + inner.length,
    }
  }

  const before = value.slice(start - prefix.length, start)
  const after = value.slice(end, end + suffix.length)
  if (before === prefix && after === suffix) {
    const nextStart = start - prefix.length
    return {
      value: `${value.slice(0, nextStart)}${selected}${value.slice(end + suffix.length)}`,
      selectionStart: nextStart,
      selectionEnd: nextStart + selected.length,
    }
  }

  const nextText = `${prefix}${text}${suffix}`
  return {
    value: `${value.slice(0, start)}${nextText}${value.slice(end)}`,
    selectionStart: start + prefix.length,
    selectionEnd: start + prefix.length + text.length,
  }
}

function linkFormat(value: string, start: number, end: number, text: string, selectionStart: number, selectionEnd: number) {
  return {
    value: `${value.slice(0, start)}${text}${value.slice(end)}`,
    selectionStart: start + selectionStart,
    selectionEnd: start + selectionEnd,
  }
}

export function insertTextAtRange(value: string, start: number, end: number, text: string) {
  const safeStart = Math.max(0, Math.min(start, value.length))
  const safeEnd = Math.max(safeStart, Math.min(end, value.length))
  const nextCaret = safeStart + text.length
  return {
    value: `${value.slice(0, safeStart)}${text}${value.slice(safeEnd)}`,
    selectionStart: nextCaret,
    selectionEnd: nextCaret,
  }
}

export function telegramCustomEmojiMarkup(emojiId: string, fallback: string) {
  const id = emojiId.trim()
  const safeFallback = Array.from(fallback.trim())[0] ?? ''
  if (!/^\d{5,}$/.test(id) || !safeFallback) return null
  return `<tg-emoji emoji-id="${id}">${safeFallback}</tg-emoji>`
}

function defaultSelection(command: FormatCommand) {
  if (command === 'link') return 'Open chart'
  if (command === 'pre') return 'code'
  return 'text'
}

function highlightTelegramTemplate(value: string, parseMode: ParseMode) {
  const pattern =
    parseMode === 'html'
      ? /(\{\{[^}]+\}\}|<\/?[a-z][^>]*>)/gi
      : /(\{\{[^}]+\}\}|\[[^\]\n]+\]\([^)]+\)|\|\||__|```|[*_~`])/g
  const parts = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(value))) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`text-${lastIndex}`} className="text-foreground">
          {value.slice(lastIndex, match.index)}
        </span>,
      )
    }
    parts.push(renderHighlightedToken(match[0], parseMode, `token-${match.index}`))
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < value.length) {
    parts.push(
      <span key={`text-${lastIndex}`} className="text-foreground">
        {value.slice(lastIndex)}
      </span>,
    )
  }

  return parts
}

function renderHighlightedToken(token: string, parseMode: ParseMode, key: string) {
  const macroKey = macroKeyFromToken(token)
  if (macroKey) {
    return (
      <span
        key={key}
        className="rounded-[3px] bg-[hsl(var(--surface-soft)/0.52)] text-[#c4b5fd] shadow-[0_0_0_1px_rgba(196,181,253,0.18)]"
      >
        {token}
      </span>
    )
  }

  return (
    <span key={key} className={highlightClass(token, parseMode)}>
      {token}
    </span>
  )
}

function macroKeyFromToken(token: string) {
  const match = token.match(/^\{\{\s*([^}]+?)\s*\}\}$/)
  return match?.[1]?.trim() ?? null
}

function highlightClass(token: string, parseMode: ParseMode) {
  if (token.startsWith('{{')) return 'text-[#c4b5fd]'
  if (parseMode === 'html') return 'text-muted-foreground'
  if (token.startsWith('[')) return 'text-[#bae6fd]'
  return 'text-[#c4b5fd]'
}
