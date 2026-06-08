import { hideInternalAiToolNames } from './aiToolNames'
import {
  extractMarkdownTables,
  stripMarkdownTablesFromText,
} from './aiMarkdownTables'

export type AiMarkdownPart =
  | { kind: 'html'; html: string }
  | { kind: 'code'; code: string; lang: string }

export function parseAiMarkdown(text: string): AiMarkdownPart[] {
  const parts: AiMarkdownPart[] = []
  const codeFencePattern = /```(\w*)\n?([\s\S]*?)```/g
  let last = 0
  let match: RegExpExecArray | null

  while ((match = codeFencePattern.exec(text)) !== null) {
    if (match.index > last) {
      parts.push({ kind: 'html', html: renderInlineAiMarkdown(text.slice(last, match.index)) })
    }
    parts.push({ kind: 'code', code: match[2].replace(/\n$/, ''), lang: match[1] })
    last = match.index + match[0].length
  }

  if (last < text.length) {
    parts.push({ kind: 'html', html: renderInlineAiMarkdown(text.slice(last)) })
  }
  return parts
}

const attachmentMarkdownPattern = /!?\[[^\]\n]*\]\(\s*attachment:[^)]+?\)/gi
const attachmentHtmlImagePattern = /<img\b[^>]*\bsrc=["']attachment:[^"']+["'][^>]*>/gi
const plainAttachmentLinePattern = /^[ \t]*attachment:[^\s)]+[ \t]*$/gim

export function stripAttachmentMarkdownReferences(text: string): string {
  return text
    .replace(attachmentHtmlImagePattern, '')
    .replace(attachmentMarkdownPattern, '')
    .replace(plainAttachmentLinePattern, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const latestUserRequestWrapperPattern =
  /^\s*## Latest user request\s*\r?\n+([\s\S]*?)\r?\n+\s*Answer this exact request\.\s*Use prior messages only if this request explicitly points back to them\.\s*$/i

export function stripInternalAiMessageWrappers(text: string): string {
  const withoutAttachments = stripAttachmentMarkdownReferences(text)
  const match = latestUserRequestWrapperPattern.exec(withoutAttachments)
  return match ? match[1].trim() : withoutAttachments
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const renderInlineTokens = (html: string): string =>
  html
    .replace(/`([^`]+)`/g, '<code class="ai-inline-code">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(
      /(https?:\/\/[^\s<"]+)/g,
      '<a href="$1" target="_blank" rel="noopener" class="text-primary/80 underline underline-offset-2 hover:text-primary break-all">$1</a>',
    )

export function stripMarkdownTables(text: string): string {
  return stripMarkdownTablesFromText(stripAttachmentMarkdownReferences(text))
}

export function renderInlineAiMarkdown(text: string): string {
  const { html, placeholders } = extractMarkdownTables(
    escapeHtml(hideInternalAiToolNames(stripInternalAiMessageWrappers(text))),
    renderInlineTokens,
  )
  const rendered = renderInlineTokens(html)
    .replace(/^### (.+)$/gm, '<h3 class="ai-h3">$1</h3>')
    .replace(/^## (.+)$/gm, '<h2 class="ai-h2">$1</h2>')
    .replace(/^# (.+)$/gm, '<h1 class="ai-h1">$1</h1>')
    .replace(/^(\d+)\. (.+)$/gm, '<oli>$2</oli>')
    .replace(/^- (.+)$/gm, '<uli>$1</uli>')
    .replace(/(<oli>[\s\S]*?<\/oli>(\s*<oli>[\s\S]*?<\/oli>)*)/g, (match) =>
      '<ol class="ai-ol">' + match.replace(/<oli>([\s\S]*?)<\/oli>/g, '<li class="ai-li">$1</li>') + '</ol>',
    )
    .replace(/(<uli>[\s\S]*?<\/uli>(\s*<uli>[\s\S]*?<\/uli>)*)/g, (match) =>
      '<ul class="ai-ul">' + match.replace(/<uli>([\s\S]*?)<\/uli>/g, '<li class="ai-li">$1</li>') + '</ul>',
    )
    .replace(/\n{2,}/g, '</p><p class="ai-p">')
    .replace(/\n/g, '<br/>')
  return placeholders.reduce(
    (acc, table, index) => acc.replace(`@@AI_TABLE_${index}@@`, table),
    rendered,
  )
}
