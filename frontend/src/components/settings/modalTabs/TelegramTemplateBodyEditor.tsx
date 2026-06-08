import {
  useCallback,
  useMemo,
  useRef,
  type FocusEvent,
  type ReactNode,
  type RefObject,
  type UIEvent,
} from 'react'
import type { TelegramTemplateParseMode } from './TelegramTemplateEditorModel'

type TelegramTemplateBodyEditorProps = {
  value: string
  parseMode: TelegramTemplateParseMode
  textareaRef: RefObject<HTMLTextAreaElement>
  onValueChange: (value: string) => void
}

export default function TelegramTemplateBodyEditor({
  value,
  parseMode,
  textareaRef,
  onValueChange,
}: TelegramTemplateBodyEditorProps) {
  const overlayRef = useRef<HTMLPreElement | null>(null)
  const highlighted = useMemo(() => highlightTelegramTemplate(value, parseMode), [value, parseMode])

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

  return (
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
  )
}

function highlightTelegramTemplate(value: string, parseMode: TelegramTemplateParseMode) {
  const pattern =
    parseMode === 'html'
      ? /(\{\{[^}]+\}\}|<\/?[a-z][^>]*>)/gi
      : /(\{\{[^}]+\}\}|\[[^\]\n]+\]\([^)]+\)|\|\||__|```|[*_~`])/g
  const parts: ReactNode[] = []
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

function renderHighlightedToken(token: string, parseMode: TelegramTemplateParseMode, key: string) {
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

function highlightClass(token: string, parseMode: TelegramTemplateParseMode) {
  if (token.startsWith('{{')) return 'text-[#c4b5fd]'
  if (parseMode === 'html') return 'text-muted-foreground'
  if (token.startsWith('[')) return 'text-[#bae6fd]'
  return 'text-[#c4b5fd]'
}
