export type RenderMarkdownTableCell = (cell: string) => string

export const splitMarkdownTableRow = (line: string) => {
  const trimmed = line.trim()
  const withoutLeading = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const withoutTrailing = withoutLeading.endsWith('|') ? withoutLeading.slice(0, -1) : withoutLeading
  return withoutTrailing.split('|').map((cell) => cell.trim())
}

export const isMarkdownTableSeparator = (line: string) => {
  const cells = splitMarkdownTableRow(line)
  return cells.length >= 2 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')))
}

export const renderMarkdownTable = (
  headers: string[],
  rows: string[][],
  renderCell: RenderMarkdownTableCell,
) => {
  const headerHtml = headers.map((header) => `<th>${renderCell(header)}</th>`).join('')
  const rowsHtml = rows
    .map((row) => `<tr>${row.map((cell) => `<td>${renderCell(cell)}</td>`).join('')}</tr>`)
    .join('')
  return `<div class="ai-table-wrap"><table class="ai-markdown-table"><thead><tr>${headerHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`
}

export const extractMarkdownTables = (
  html: string,
  renderCell: RenderMarkdownTableCell,
) => {
  const placeholders: string[] = []
  const lines = html.split('\n')
  const out: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index]
    const next = lines[index + 1]
    if (current?.includes('|') && next && isMarkdownTableSeparator(next)) {
      const headers = splitMarkdownTableRow(current)
      const rows: string[][] = []
      index += 2
      while (index < lines.length && lines[index].includes('|')) {
        const row = splitMarkdownTableRow(lines[index])
        if (row.length !== headers.length) break
        rows.push(row)
        index += 1
      }
      index -= 1
      if (headers.length >= 2 && rows.length > 0) {
        const placeholder = `@@AI_TABLE_${placeholders.length}@@`
        placeholders.push(renderMarkdownTable(headers, rows, renderCell))
        out.push(placeholder)
        continue
      }
      out.push(current)
      out.push(next)
      continue
    }
    out.push(current)
  }

  return { html: out.join('\n'), placeholders }
}

export const stripMarkdownTablesFromText = (text: string): string => {
  const lines = text.split(/\r?\n/)
  const out: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const current = lines[index]
    const next = lines[index + 1]
    if (current?.includes('|') && next && isMarkdownTableSeparator(next)) {
      index += 2
      while (index < lines.length && lines[index].includes('|')) {
        index += 1
      }
      index -= 1
      continue
    }
    out.push(current)
  }

  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
