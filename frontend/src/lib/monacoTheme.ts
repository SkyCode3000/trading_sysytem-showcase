export type MonacoThemeId = 'dark-pro' | 'light-pro' | 'contrast'

export type MonacoRule = {
  token: string
  foreground: string
  fontStyle?: string
}

export type MonacoUiColors = {
  selection: string
  selectionHighlight: string
  lineNumber: string
  lineNumberActive: string
}

export const MONACO_ACCENT_BY_THEME: Record<MonacoThemeId, string> = {
  'dark-pro': '#2962FF',
  'light-pro': '#2563EB',
  contrast: '#F6C945',
}

export const MONACO_RULES_BY_THEME: Record<MonacoThemeId, MonacoRule[]> = {
  'dark-pro': [
    { token: 'comment', foreground: '6A6E7A', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'CC7832' },
    { token: 'type', foreground: '26A69A' },
    { token: 'variable.predefined', foreground: '2962FF' },
    { token: 'string', foreground: '6A8759' },
    { token: 'number', foreground: '6897BB' },
    { token: 'number.float', foreground: '6897BB' },
    { token: 'operator', foreground: 'D1D4DC' },
    { token: 'identifier', foreground: 'D1D4DC' },
    { token: 'annotation', foreground: 'BBB529' },
  ],
  'light-pro': [
    { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'B45309' },
    { token: 'type', foreground: '0F766E' },
    { token: 'variable.predefined', foreground: '1D4ED8' },
    { token: 'string', foreground: '047857' },
    { token: 'number', foreground: '1E3A8A' },
    { token: 'number.float', foreground: '1E3A8A' },
    { token: 'operator', foreground: '111827' },
    { token: 'identifier', foreground: '111827' },
    { token: 'annotation', foreground: '7C3AED' },
  ],
  contrast: [
    { token: 'comment', foreground: 'E2E8F0', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'FBBF24' },
    { token: 'type', foreground: '22D3EE' },
    { token: 'variable.predefined', foreground: 'FDE047' },
    { token: 'string', foreground: 'A7F3D0' },
    { token: 'number', foreground: '93C5FD' },
    { token: 'number.float', foreground: '93C5FD' },
    { token: 'operator', foreground: 'F9FAFB' },
    { token: 'identifier', foreground: 'F9FAFB' },
    { token: 'annotation', foreground: 'F472B6' },
  ],
}

export const MONACO_UI_BY_THEME: Record<MonacoThemeId, MonacoUiColors> = {
  'dark-pro': {
    selection: '#264F78',
    selectionHighlight: '#264F7854',
    lineNumber: '#4E5258',
    lineNumberActive: '#787B86',
  },
  'light-pro': {
    selection: '#DBEAFE',
    selectionHighlight: '#2563EB1F',
    lineNumber: '#9CA3AF',
    lineNumberActive: '#6B7280',
  },
  contrast: {
    selection: '#3B4252',
    selectionHighlight: '#F6C9452E',
    lineNumber: '#9CA3AF',
    lineNumberActive: '#E5E7EB',
  },
}
