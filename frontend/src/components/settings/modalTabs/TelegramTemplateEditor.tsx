import {
  Bold,
  Braces,
  Code2,
  Italic,
  Link2,
  Shield,
  Strikethrough,
  Underline,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useMemo, useRef, type FocusEvent, type RefObject, type UIEvent } from 'react'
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
  const normalizedMode = normalizeParseMode(parseMode)
  const highlighted = useMemo(() => highlightTelegramTemplate(value, normalizedMode), [value, normalizedMode])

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
              className="inline-flex items-center gap-2 rounded-lg border border-primary/20 bg-[hsl(var(--primary)/0.08)] px-2.5 py-1.5 text-xs text-foreground transition hover:border-primary/35 hover:bg-[hsl(var(--primary)/0.13)]"
            >
              <Braces size={12} className="text-[hsl(var(--primary))]" />
              <span className="font-semibold">{macro.label}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{`{{${macro.key}}}`}</span>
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
        className="rounded-[3px] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary))] shadow-[0_0_0_1px_hsl(var(--primary)/0.14)]"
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
  if (token.startsWith('{{')) return 'text-[hsl(var(--primary))]'
  if (parseMode === 'html') return 'text-cyan-300'
  if (token.startsWith('[')) return 'text-[hsl(var(--tv-green))]'
  return 'text-[hsl(var(--primary))]'
}
