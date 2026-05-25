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
import { useMemo, useState, type RefObject } from 'react'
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
  const [scrollTop, setScrollTop] = useState(0)
  const normalizedMode = normalizeParseMode(parseMode)
  const highlighted = useMemo(() => highlightTelegramTemplate(value, normalizedMode), [value, normalizedMode])

  const applyFormat = (command: FormatCommand) => {
    const input = textareaRef.current
    const nextMode = normalizedMode === 'plain' ? 'markdown' : normalizedMode
    if (nextMode !== normalizedMode) onParseModeChange(nextMode)

    const start = input?.selectionStart ?? value.length
    const end = input?.selectionEnd ?? value.length
    const selected = value.slice(start, end)
    const formatted = formatSelection(command, nextMode, selected)
    const nextValue = `${value.slice(0, start)}${formatted.text}${value.slice(end)}`
    onValueChange(nextValue)

    window.requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(start + formatted.selectionStart, start + formatted.selectionEnd)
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
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] m-0 whitespace-pre-wrap break-words px-3 py-2 font-mono text-[13px] leading-5 text-foreground"
            style={{ transform: `translateY(-${scrollTop}px)` }}
          >
            {highlighted.length ? highlighted : <span className="text-muted-foreground">...</span>}
          </pre>
          <textarea
            ref={textareaRef}
            value={value}
            rows={12}
            spellCheck={false}
            onChange={(event) => onValueChange(event.target.value)}
            onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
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
              onClick={() => onInsertMacro(macro.key)}
              title={macro.sample}
              className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-1.5 text-xs text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
            >
              <Braces size={12} />
              {`{{${macro.key}}}`}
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

function formatSelection(command: FormatCommand, parseMode: ParseMode, selected: string) {
  const text = selected || defaultSelection(command)
  if (parseMode === 'html') return htmlFormat(command, text, selected.length)
  return markdownFormat(command, text, selected.length)
}

function markdownFormat(command: FormatCommand, text: string, selectedLength: number) {
  switch (command) {
    case 'bold':
      return wrap('*', '*', text, selectedLength)
    case 'italic':
      return wrap('_', '_', text, selectedLength)
    case 'underline':
      return wrap('__', '__', text, selectedLength)
    case 'strike':
      return wrap('~', '~', text, selectedLength)
    case 'spoiler':
      return wrap('||', '||', text, selectedLength)
    case 'code':
      return wrap('`', '`', text, selectedLength)
    case 'pre':
      return wrap('```\n', '\n```', text, selectedLength)
    case 'link':
      return linkFormat(`[${text}](https://example.com)`, 1, 1 + text.length, selectedLength)
  }
}

function htmlFormat(command: FormatCommand, text: string, selectedLength: number) {
  switch (command) {
    case 'bold':
      return wrap('<b>', '</b>', text, selectedLength)
    case 'italic':
      return wrap('<i>', '</i>', text, selectedLength)
    case 'underline':
      return wrap('<u>', '</u>', text, selectedLength)
    case 'strike':
      return wrap('<s>', '</s>', text, selectedLength)
    case 'spoiler':
      return wrap('<span class="tg-spoiler">', '</span>', text, selectedLength)
    case 'code':
      return wrap('<code>', '</code>', text, selectedLength)
    case 'pre':
      return wrap('<pre>', '</pre>', text, selectedLength)
    case 'link':
      return linkFormat(`<a href="https://example.com">${text}</a>`, 30, 30 + text.length, selectedLength)
  }
}

function wrap(prefix: string, suffix: string, text: string, selectedLength: number) {
  return {
    text: `${prefix}${text}${suffix}`,
    selectionStart: selectedLength ? prefix.length : prefix.length,
    selectionEnd: prefix.length + text.length,
  }
}

function linkFormat(text: string, start: number, end: number, selectedLength: number) {
  return {
    text,
    selectionStart: selectedLength ? start : start,
    selectionEnd: end,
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
    parts.push(
      <span key={`token-${match.index}`} className={highlightClass(match[0], parseMode)}>
        {match[0]}
      </span>,
    )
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

function highlightClass(token: string, parseMode: ParseMode) {
  if (token.startsWith('{{')) return 'font-semibold text-[hsl(var(--tv-blue))]'
  if (parseMode === 'html') return 'font-semibold text-[hsl(var(--tv-amber))]'
  if (token.startsWith('[')) return 'font-semibold text-[hsl(var(--tv-green))]'
  return 'font-semibold text-[hsl(var(--primary))]'
}
