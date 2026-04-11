import type { InputSchema } from '../../lib/api'

export type InputRow = {
  inlineId: string | null
  items: InputSchema[]
}

export type InputSection = {
  key: string
  label: string | null
  rows: InputRow[]
}

export const buildInputSections = (inputs: InputSchema[]): InputSection[] => {
  const sections: InputSection[] = []

  inputs.forEach((input) => {
    const groupLabel = input.group?.trim() || null
    const key = groupLabel || '__default__'
    let section = sections[sections.length - 1]
    if (!section || section.key !== key) {
      section = { key, label: groupLabel, rows: [] }
      sections.push(section)
    }

    const inlineId = input.inline?.trim() || null
    const lastRow = section.rows[section.rows.length - 1]
    if (inlineId && lastRow?.inlineId === inlineId) {
      lastRow.items.push(input)
      return
    }

    section.rows.push({ inlineId, items: [input] })
  })

  return sections
}

export const formatBooleanInputValue = (raw: unknown) =>
  raw === true || raw === 'true' || raw === 1 || raw === '1'
