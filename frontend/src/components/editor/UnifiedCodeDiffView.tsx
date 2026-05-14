import type { UnifiedDiff, UnifiedDiffLine } from '../../features/aiChat/aiCodeReviewDiff'
import { cn } from '../../lib/cn'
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

type HighlightSegment = {
  className?: string
  text: string
}

const isIdentifierStart = (char: string) => /[A-Za-z_]/.test(char)
const isIdentifierChar = (char: string) => /[A-Za-z0-9_]/.test(char)
const isDigit = (char: string) => /[0-9]/.test(char)
const isOperatorChar = (char: string) => /[=><!~?:&|+*/^%-]/.test(char)

const classifyIdentifier = (word: string, nextNonSpace: string | undefined) => {
  if (DECLARATION_KEYWORDS.has(word)) return 'text-[#178BFF] font-semibold'
  if (STORAGE_KEYWORDS.has(word) || TYPE_KEYWORDS.has(word)) return 'text-[#2CD6C8] font-semibold'
  if (CONSTANTS.has(word) || SERIES_NAMES.has(word)) return 'text-[#FF6B7A] font-semibold'
  if (KEYWORDS.has(word)) return 'text-[#2CD6C8]'
  if (BUILTINS.has(word) || nextNonSpace === '(') return 'text-[#178BFF]'
  return 'text-[#D8D8D8] font-medium'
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

const highlightPineLine = (line: string): HighlightSegment[] => {
  const segments: HighlightSegment[] = []
  let index = 0

  while (index < line.length) {
    const char = line[index]
    const next = line[index + 1]

    if (char === '/' && next === '/') {
      segments.push({ text: line.slice(index), className: 'text-[#7A7A7A] italic' })
      break
    }

    if (char === '"' || char === "'") {
      const end = readString(line, index)
      segments.push({ text: line.slice(index, end), className: 'text-[#1DBF3A]' })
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
      segments.push({ text: line.slice(index, end), className: 'text-[#FF9800]' })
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
        className: classifyIdentifier(word, line[nextIndex]),
      })
      index = end
      continue
    }

    if (isOperatorChar(char)) {
      let end = index + 1
      while (end < line.length && isOperatorChar(line[end])) end += 1
      segments.push({ text: line.slice(index, end), className: 'text-[#2CD6C8]' })
      index = end
      continue
    }

    segments.push({ text: char, className: 'text-[#D8D8D8]' })
    index += 1
  }

  return segments
}

const lineToneClasses = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') {
    return {
      row: 'bg-[#0E2F20]',
      number: 'bg-[#174D2D] text-[#C8E6D2]',
      sign: 'bg-[#0E2F20] text-[#C8E6D2]',
    }
  }
  if (kind === 'remove') {
    return {
      row: 'bg-[#2D171C]',
      number: 'bg-[#5A2027] text-[#FFD8DD]',
      sign: 'bg-[#2D171C] text-[#FFD8DD]',
    }
  }
  if (kind === 'hunk') {
    return {
      row: 'bg-[#0D203A]/65',
      number: 'bg-[#123B70]/70 text-[#9CC6FF]',
      sign: 'bg-[#0D203A]/65 text-[#8B949E]',
    }
  }
  return {
    row: 'bg-[#0D1117]',
    number: 'bg-[#0D1117] text-[#6E7681]',
    sign: 'bg-[#0D1117] text-[#6E7681]',
  }
}

const lineSign = (kind: UnifiedDiffLine['kind']) => {
  if (kind === 'add') return '+'
  if (kind === 'remove') return '-'
  return ''
}

function DiffCodeLine({ line }: { line: UnifiedDiffLine }) {
  if (line.kind === 'hunk') {
    const tone = lineToneClasses(line.kind)
    return (
      <div className={cn(DIFF_GRID_CLASS, 'h-4 text-[11px] leading-4', tone.row)}>
        <div className={cn('select-none px-2 text-right', tone.number)}>...</div>
        <div className={cn('select-none px-2 text-right', tone.number)} />
        <div className={cn('select-none px-1', tone.sign)} />
        <div className="border-l border-[#1F6FEB]/10" aria-hidden="true" />
      </div>
    )
  }

  const tone = lineToneClasses(line.kind)
  const oldLine = line.oldLine?.toString() ?? ''
  const newLine = line.newLine?.toString() ?? ''
  return (
    <div className={cn(DIFF_GRID_CLASS, tone.row)}>
      <div className={cn('select-none px-2 text-right', tone.number)}>{oldLine}</div>
      <div className={cn('select-none px-2 text-right', tone.number)}>{newLine}</div>
      <div className={cn('select-none px-1 text-center', tone.sign)}>{lineSign(line.kind)}</div>
      <pre className="m-0 overflow-visible px-3 text-[#D8D8D8]">
        {highlightPineLine(line.text).map((segment, index) => (
          <span key={`${index}-${segment.text}`} className={segment.className}>
            {segment.text}
          </span>
        ))}
      </pre>
    </div>
  )
}

export default function UnifiedCodeDiffView({ diff }: { diff: UnifiedDiff }) {
  const visibleLines = diff.lines.filter((line) => line.kind !== 'hunk')

  return (
    <div className="flex h-full min-h-0 overflow-hidden bg-[#0D1117] font-mono text-[13px] leading-5 text-[#D8D8D8]">
      <div className="min-h-0 flex-1 overflow-auto [scrollbar-color:#30363D_transparent]">
        <div className="min-w-max py-2">
          {visibleLines.map((line, index) => (
            <DiffCodeLine key={`${index}-${line.kind}-${line.oldLine ?? ''}-${line.newLine ?? ''}`} line={line} />
          ))}
        </div>
      </div>
    </div>
  )
}
