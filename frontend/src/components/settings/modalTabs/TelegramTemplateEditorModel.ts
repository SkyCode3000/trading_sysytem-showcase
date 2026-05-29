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
