import type { UnifiedDiff, UnifiedDiffLine } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
import type { MonacoThemeId } from '../../lib/monacoTheme'
import {
  PINE_BUILTINS,
  PINE_CONSTANTS,
  PINE_DECLARATIONS,
  PINE_KEYWORDS,
  PINE_SERIES,
  PINE_STORAGE_KEYWORDS,
  PINE_TYPE_KEYWORDS,
} from './pineMonarchLanguage'

const DECLARATION_KEYWORDS = new Set(PINE_DECLARATIONS)
const STORAGE_KEYWORDS = new Set(PINE_STORAGE_KEYWORDS)
const TYPE_KEYWORDS = new Set(PINE_TYPE_KEYWORDS)
const KEYWORDS = new Set(PINE_KEYWORDS)
const CONSTANTS = new Set(PINE_CONSTANTS)
const SERIES_NAMES = new Set(PINE_SERIES)
const BUILTINS = new Set(PINE_BUILTINS)
const DIFF_GRID_CLASS = 'grid min-w-max grid-cols-[42px_42px_24px_minmax(720px,1fr)]'

type DiffTokenPalette = {
  builtin: string
  comment: string
  constant: string
  declaration: string
  defaultText: string
  identifier: string
  keyword: string
  number: string
  operator: string
  string: string
  type: string
}

type DiffTonePalette = {
  number: string
  row: string
  sign: string
}

type DiffThemePalette = {
  container: string
  scroller: string
  tones: Record<UnifiedDiffLine['kind'], DiffTonePalette>
  tokens: DiffTokenPalette
}

const darkTokenPalette: DiffTokenPalette = {
  builtin: 'text-[#178BFF]',
  comment: 'text-[#7A7A7A] italic',
  constant: 'text-[#FF6B7A] font-semibold',
  declaration: 'text-[#178BFF] font-semibold',
  defaultText: 'text-[#D8D8D8]',
  identifier: 'text-[#D8D8D8] font-medium',
  keyword: 'text-[#2CD6C8]',
  number: 'text-[#FF9800]',
  operator: 'text-[#2CD6C8]',
  string: 'text-[#1DBF3A]',
  type: 'text-[#2CD6C8] font-semibold',
}

const DIFF_THEMES: Record<MonacoThemeId, DiffThemePalette> = {
  'dark-pro': {
    container: 'bg-[#0D1117] text-[#D8D8D8]',
    scroller: '[scrollbar-color:#30363D_transparent]',
    tokens: darkTokenPalette,
    tones: {
      add: {
        row: 'bg-[#0E2F20]',
        number: 'bg-[#174D2D] text-[#C8E6D2]',
        sign: 'bg-[#0E2F20] text-[#C8E6D2]',
      },
      remove: {
        row: 'bg-[#2D171C]',
        number: 'bg-[#5A2027] text-[#FFD8DD]',
        sign: 'bg-[#2D171C] text-[#FFD8DD]',
      },
      hunk: {
        row: 'bg-[#0D203A]/65',
        number: 'bg-[#123B70]/70 text-[#9CC6FF]',
        sign: 'bg-[#0D203A]/65 text-[#8B949E]',
      },
      context: {
        row: 'bg-[#0D1117]',
        number: 'bg-[#0D1117] text-[#6E7681]',
        sign: 'bg-[#0D1117] text-[#6E7681]',
      },
    },
  },
  'light-pro': {
    container: 'bg-[#FFFFFF] text-[#24292F]',
    scroller: '[scrollbar-color:#D0D7DE_transparent]',
    tokens: {
      builtin: 'text-[#0969DA]',
      comment: 'text-[#6E7781] italic',
      constant: 'text-[#CF222E] font-semibold',
      declaration: 'text-[#0969DA] font-semibold',
      defaultText: 'text-[#24292F]',
      identifier: 'text-[#24292F] font-medium',
      keyword: 'text-[#0550AE]',
      number: 'text-[#953800]',
      operator: 'text-[#0550AE]',
      string: 'text-[#116329]',
      type: 'text-[#0550AE] font-semibold',
    },
    tones: {
      add: {
        row: 'bg-[#DAFBE1]',
        number: 'bg-[#ACEEBB] text-[#24292F]',
        sign: 'bg-[#DAFBE1] text-[#1A7F37]',
      },
      remove: {
        row: 'bg-[#FFEBE9]',
        number: 'bg-[#FFCECB] text-[#24292F]',
        sign: 'bg-[#FFEBE9] text-[#CF222E]',
      },
      hunk: {
        row: 'bg-[#DDF4FF]',
        number: 'bg-[#B6E3FF] text-[#0969DA]',
        sign: 'bg-[#DDF4FF] text-[#57606A]',
      },
      context: {
        row: 'bg-[#FFFFFF]',
        number: 'bg-[#FFFFFF] text-[#6E7781]',
        sign: 'bg-[#FFFFFF] text-[#6E7781]',
      },
    },
  },
  contrast: {
    container: 'bg-[#0B0B12] text-[#F8F8F2]',
    scroller: '[scrollbar-color:#44475A_transparent]',
    tokens: {
      ...darkTokenPalette,
      builtin: 'text-[#8BE9FD]',
      declaration: 'text-[#8BE9FD] font-semibold',
      defaultText: 'text-[#F8F8F2]',
      identifier: 'text-[#F8F8F2] font-medium',
      keyword: 'text-[#BD93F9]',
      operator: 'text-[#FF79C6]',
      type: 'text-[#8BE9FD] font-semibold',
    },
    tones: {
      add: {
        row: 'bg-[#12361F]',
        number: 'bg-[#1D5A33] text-[#D6FFE0]',
        sign: 'bg-[#12361F] text-[#D6FFE0]',
      },
      remove: {
        row: 'bg-[#3B171F]',
        number: 'bg-[#732630] text-[#FFE1E6]',
        sign: 'bg-[#3B171F] text-[#FFE1E6]',
      },
      hunk: {
        row: 'bg-[#1C2240]',
        number: 'bg-[#2E3B72] text-[#C8D3FF]',
        sign: 'bg-[#1C2240] text-[#C8D3FF]',
      },
      context: {
        row: 'bg-[#0B0B12]',
        number: 'bg-[#0B0B12] text-[#7C8493]',
        sign: 'bg-[#0B0B12] text-[#7C8493]',
      },
    },
  },
}

type HighlightSegment = {
  className?: string
  text: string
}

const isIdentifierStart = (char: string) => /[A-Za-z_]/.test(char)
const isIdentifierChar = (char: string) => /[A-Za-z0-9_]/.test(char)
const isDigit = (char: string) => /[0-9]/.test(char)
const isOperatorChar = (char: string) => /[=><!~?:&|+*/^%-]/.test(char)

const classifyIdentifier = (
  word: string,
  nextNonSpace: string | undefined,
  tokens: DiffTokenPalette,
) => {
  if (DECLARATION_KEYWORDS.has(word)) return tokens.declaration
  if (STORAGE_KEYWORDS.has(word) || TYPE_KEYWORDS.has(word)) return tokens.type
  if (CONSTANTS.has(word) || SERIES_NAMES.has(word)) return tokens.constant
  if (KEYWORDS.has(word)) return tokens.keyword
  if (BUILTINS.has(word) || nextNonSpace === '(') return tokens.builtin
  return tokens.identifier
}

const readString = (line: string, start: number) => {
  const quote = line[start]
  let index = start + 1
  while (index < line.length) {
    if (line[index] === '\\') {
      index += 2
      continue
    }
    if (line[index] === quote) {
      index += 1
      break
    }
    index += 1
  }
  return index
}

const highlightPineLine = (line: string, tokens: DiffTokenPalette): HighlightSegment[] => {
  const segments: HighlightSegment[] = []
  let index = 0

  while (index < line.length) {
    const char = line[index]
    const next = line[index + 1]

    if (char === '/' && next === '/') {
      segments.push({ text: line.slice(index), className: tokens.comment })
      break
    }

    if (char === '"' || char === "'") {
      const end = readString(line, index)
      segments.push({ text: line.slice(index, end), className: tokens.string })
      index = end
      continue
    }

    if (/\s/.test(char)) {
      let end = index + 1
      while (end < line.length && /\s/.test(line[end])) end += 1
      segments.push({ text: line.slice(index, end) })
      index = end
      continue
    }

    if (isDigit(char) || (char === '.' && isDigit(next || ''))) {
      let end = index + 1
      while (end < line.length && /[0-9._]/.test(line[end])) end += 1
      if (/[eE]/.test(line[end] || '')) {
        end += 1
        if (/[+-]/.test(line[end] || '')) end += 1
        while (end < line.length && isDigit(line[end])) end += 1
      }
      segments.push({ text: line.slice(index, end), className: tokens.number })
      index = end
      continue
    }

    if (isIdentifierStart(char)) {
      let end = index + 1
      while (end < line.length && isIdentifierChar(line[end])) end += 1
      const word = line.slice(index, end)
      let nextIndex = end
      while (nextIndex < line.length && /\s/.test(line[nextIndex])) nextIndex += 1
      segments.push({
        text: word,
        className: classifyIdentifier(word, line[nextIndex], tokens),
      })
      index = end
      continue
    }

    if (isOperatorChar(char)) {
      let end = index + 1
      while (end < line.length && isOperatorChar(line[end])) end += 1
      segments.push({ text: line.slice(index, end), className: tokens.operator })
      index = end
      continue
    }

    segments.push({ text: char, className: tokens.defaultText })
    index += 1
  }

  return segments
}

const lineSign = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return '+'
  if (kind === 'remove') return '-'
  return ''
}

function DiffCodeLine({
  line,
  theme,
}: {
  line: UnifiedDiffLine
  theme: DiffThemePalette
}) {
  const tone = theme.tones[line.kind]

  if (line.kind === 'hunk') {
    return (
      <div className={cn(DIFF_GRID_CLASS, 'h-4 text-[11px] leading-4', tone.row)}>
        <div className={cn('select-none px-2 text-right', tone.number)}>...</div>
        <div className={cn('select-none px-2 text-right', tone.number)} />
        <div className={cn('select-none px-1', tone.sign)} />
        <div className="border-l border-[#1F6FEB]/10" aria-hidden="true" />
      </div>
    )
  }

  const oldLine = line.oldLine?.toString() ?? ''
  const newLine = line.newLine?.toString() ?? ''
  return (
    <div className={cn(DIFF_GRID_CLASS, tone.row)}>
      <div className={cn('select-none px-2 text-right', tone.number)}>{oldLine}</div>
      <div className={cn('select-none px-2 text-right', tone.number)}>{newLine}</div>
      <div className={cn('select-none px-1 text-center', tone.sign)}>{lineSign(line.kind)}</div>
      <pre className={cn('m-0 overflow-visible px-3', theme.tokens.defaultText)}>
        {highlightPineLine(line.text, theme.tokens).map((segment, index) => (
          <span key={`${index}-${segment.text}`} className={segment.className}>
            {segment.text}
          </span>
        ))}
      </pre>
    </div>
  )
}

export default function UnifiedCodeDiffView({
  diff,
  themeId,
}: {
  diff: UnifiedDiff
  themeId: string
}) {
  const resolvedThemeId = Object.prototype.hasOwnProperty.call(DIFF_THEMES, themeId)
    ? (themeId as MonacoThemeId)
    : 'dark-pro'
  const theme = DIFF_THEMES[resolvedThemeId]
  const visibleLines = diff.lines.filter((line) => line.kind !== 'hunk')

  return (
    <div className={cn('flex h-full min-h-0 overflow-hidden font-mono text-[13px] leading-5', theme.container)}>
      <div className={cn('min-h-0 flex-1 overflow-auto', theme.scroller)}>
        <div className="min-w-max py-2">
          {visibleLines.map((line, index) => (
            <DiffCodeLine
              key={`${index}-${line.kind}-${line.oldLine ?? ''}-${line.newLine ?? ''}`}
              line={line}
              theme={theme}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
