export type UnifiedDiffLineKind = 'hunk' | 'context' | 'add' | 'remove'

export type UnifiedDiffLine = {
  kind: UnifiedDiffLineKind
  oldLine?: number
  newLine?: number
  text: string
}

export type UnifiedDiff = {
  lines: UnifiedDiffLine[]
  additions: number
  deletions: number
  hunks: number
}

type Edit =
  | { kind: 'context'; text: string }
  | { kind: 'add'; text: string }
  | { kind: 'remove'; text: string }

const MAX_LCS_CELLS = 220_000

const splitLines = (code: string) => code.replace(/\r\n/g, '\n').split('\n')

const buildFallbackEdits = (before: string[], after: string[]): Edit[] => {
  let prefix = 0
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) {
    prefix += 1
  }

  let suffix = 0
  while (
    suffix + prefix < before.length &&
    suffix + prefix < after.length &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1
  }

  return [
    ...before.slice(0, prefix).map((text) => ({ kind: 'context' as const, text })),
    ...before.slice(prefix, before.length - suffix).map((text) => ({ kind: 'remove' as const, text })),
    ...after.slice(prefix, after.length - suffix).map((text) => ({ kind: 'add' as const, text })),
    ...before.slice(before.length - suffix).map((text) => ({ kind: 'context' as const, text })),
  ]
}

const buildLcsEdits = (before: string[], after: string[]): Edit[] => {
  if (before.length * after.length > MAX_LCS_CELLS) {
    return buildFallbackEdits(before, after)
  }

  const rows = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1))
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      rows[i][j] = before[i] === after[j]
        ? rows[i + 1][j + 1] + 1
        : Math.max(rows[i + 1][j], rows[i][j + 1])
    }
  }

  const edits: Edit[] = []
  let i = 0
  let j = 0
  while (i < before.length && j < after.length) {
    if (before[i] === after[j]) {
      edits.push({ kind: 'context', text: before[i] })
      i += 1
      j += 1
    } else if (rows[i + 1][j] >= rows[i][j + 1]) {
      edits.push({ kind: 'remove', text: before[i] })
      i += 1
    } else {
      edits.push({ kind: 'add', text: after[j] })
      j += 1
    }
  }

  while (i < before.length) {
    edits.push({ kind: 'remove', text: before[i] })
    i += 1
  }
  while (j < after.length) {
    edits.push({ kind: 'add', text: after[j] })
    j += 1
  }

  return edits
}

const countBefore = (edits: Edit[], endIndex: number, predicate: (edit: Edit) => boolean) => {
  let count = 0
  for (let index = 0; index < endIndex; index += 1) {
    if (predicate(edits[index])) count += 1
  }
  return count
}

const buildRanges = (edits: Edit[], contextLines: number) => {
  const changed = edits
    .map((edit, index) => (edit.kind === 'context' ? -1 : index))
    .filter((index) => index >= 0)
  const ranges: Array<{ start: number; end: number }> = []
  for (const index of changed) {
    const start = Math.max(0, index - contextLines)
    const end = Math.min(edits.length - 1, index + contextLines)
    const last = ranges[ranges.length - 1]
    if (last && start <= last.end + 1) {
      last.end = Math.max(last.end, end)
    } else {
      ranges.push({ start, end })
    }
  }
  return ranges
}

export const buildUnifiedCodeDiff = (
  beforeCode: string,
  afterCode: string,
  contextLines = 3,
): UnifiedDiff => {
  const before = splitLines(beforeCode)
  const after = splitLines(afterCode)
  const edits = buildLcsEdits(before, after)
  const additions = edits.filter((edit) => edit.kind === 'add').length
  const deletions = edits.filter((edit) => edit.kind === 'remove').length
  const ranges = buildRanges(edits, contextLines)
  const lines: UnifiedDiffLine[] = []

  for (const range of ranges) {
    let oldLine = countBefore(edits, range.start, (edit) => edit.kind !== 'add') + 1
    let newLine = countBefore(edits, range.start, (edit) => edit.kind !== 'remove') + 1
    const rangeEdits = edits.slice(range.start, range.end + 1)
    const oldCount = rangeEdits.filter((edit) => edit.kind !== 'add').length
    const newCount = rangeEdits.filter((edit) => edit.kind !== 'remove').length
    lines.push({
      kind: 'hunk',
      text: `@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`,
    })

    for (const edit of rangeEdits) {
      if (edit.kind === 'add') {
        lines.push({ kind: 'add', newLine, text: edit.text })
        newLine += 1
      } else if (edit.kind === 'remove') {
        lines.push({ kind: 'remove', oldLine, text: edit.text })
        oldLine += 1
      } else {
        lines.push({ kind: 'context', oldLine, newLine, text: edit.text })
        oldLine += 1
        newLine += 1
      }
    }
  }

  return {
    lines,
    additions,
    deletions,
    hunks: ranges.length,
  }
}
