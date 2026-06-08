export type TelegramTemplateParseMode = 'plain' | 'markdown' | 'html'

export type TelegramTemplateFormatCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'spoiler'
  | 'code'
  | 'pre'
  | 'link'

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

export function normalizeTelegramTemplateParseMode(value: string): TelegramTemplateParseMode {
  return value === 'markdown' || value === 'html' ? value : 'plain'
}

export function formatTelegramTemplateRange(
  command: TelegramTemplateFormatCommand,
  parseMode: TelegramTemplateParseMode,
  value: string,
  start: number,
  end: number,
) {
  const selected = value.slice(start, end)
  const text = selected || defaultSelection(command)
  if (parseMode === 'html') return htmlFormat(command, value, start, end, text)
  return markdownFormat(command, value, start, end, text)
}

function markdownFormat(
  command: TelegramTemplateFormatCommand,
  value: string,
  start: number,
  end: number,
  text: string,
) {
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

function htmlFormat(
  command: TelegramTemplateFormatCommand,
  value: string,
  start: number,
  end: number,
  text: string,
) {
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

function toggleWrap(
  value: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
  text: string,
) {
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

function linkFormat(
  value: string,
  start: number,
  end: number,
  text: string,
  selectionStart: number,
  selectionEnd: number,
) {
  return {
    value: `${value.slice(0, start)}${text}${value.slice(end)}`,
    selectionStart: start + selectionStart,
    selectionEnd: start + selectionEnd,
  }
}

function defaultSelection(command: TelegramTemplateFormatCommand) {
  if (command === 'link') return 'Open chart'
  if (command === 'pre') return 'code'
  return 'text'
}
