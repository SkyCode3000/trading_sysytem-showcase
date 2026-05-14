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
  accent: string
  surface: string
  surfaceBorder: string
  surfaceHover: string
  badge: string
  badgeFg: string
  error: string
  warning: string
}

export const MONACO_RULES_BY_THEME: Record<MonacoThemeId, MonacoRule[]> = {
  'dark-pro': [
    { token: 'comment', foreground: '7A7A7A', fontStyle: 'italic' },
    { token: 'annotation', foreground: '8A8A8A', fontStyle: 'bold' },
    { token: 'keyword', foreground: '2CD6C8' },
    { token: 'keyword.storage', foreground: '2CD6C8', fontStyle: 'bold' },
    { token: 'keyword.declaration', foreground: '178BFF', fontStyle: 'bold' },
    { token: 'constant.language', foreground: 'FF6B7A', fontStyle: 'bold' },
    { token: 'type', foreground: '2CD6C8', fontStyle: 'bold' },
    { token: 'variable.predefined', foreground: '178BFF' },
    { token: 'variable.language', foreground: 'FF6B7A', fontStyle: 'bold' },
    { token: 'function', foreground: '178BFF' },
    { token: 'string', foreground: '1DBF3A' },
    { token: 'string.escape', foreground: 'FF9800' },
    { token: 'string.invalid', foreground: 'FF6B7A' },
    { token: 'number', foreground: 'FF9800' },
    { token: 'number.float', foreground: 'FF9800' },
    { token: 'operator', foreground: '2CD6C8' },
    { token: 'identifier', foreground: 'D8D8D8', fontStyle: 'bold' },
    { token: 'delimiter', foreground: 'D8D8D8' },
    { token: '', foreground: 'D8D8D8' },
  ],
  'light-pro': [
    { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
    { token: 'keyword', foreground: '7C3AED' },
    { token: 'type', foreground: '0F766E' },
    { token: 'variable.predefined', foreground: '1D4ED8' },
    { token: 'string', foreground: '047857' },
    { token: 'number', foreground: 'B45309' },
    { token: 'number.float', foreground: 'B45309' },
    { token: 'operator', foreground: '0369A1' },
    { token: 'identifier', foreground: '1F2937' },
    { token: 'annotation', foreground: '6D28D9', fontStyle: 'bold' },
    { token: 'delimiter', foreground: '6B7280' },
    { token: '', foreground: '1F2937' },
  ],
  contrast: [
    { token: 'comment', foreground: '7C8493', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'BD93F9' },
    { token: 'type', foreground: '8BE9FD' },
    { token: 'variable.predefined', foreground: '50FA7B' },
    { token: 'string', foreground: 'F1FA8C' },
    { token: 'number', foreground: 'FFB86C' },
    { token: 'number.float', foreground: 'FFB86C' },
    { token: 'operator', foreground: 'FF79C6' },
    { token: 'identifier', foreground: 'F8F8F2' },
    { token: 'annotation', foreground: 'FFB86C', fontStyle: 'bold' },
    { token: 'delimiter', foreground: 'F8F8F2' },
    { token: '', foreground: 'F8F8F2' },
  ],
}

export const MONACO_UI_BY_THEME: Record<MonacoThemeId, MonacoUiColors> = {
  'dark-pro': {
    selection: '#17315F',
    selectionHighlight: '#17315F88',
    lineNumber: '#858585',
    lineNumberActive: '#D8D8D8',
    accent: '#178BFF',
    surface: '#161B22',
    surfaceBorder: '#30363D',
    surfaceHover: '#21262D',
    badge: '#178BFF',
    badgeFg: '#FFFFFF',
    error: '#FF6B7A',
    warning: '#FF9800',
  },
  'light-pro': {
    selection: '#C8D8F0',
    selectionHighlight: '#ADC9F066',
    lineNumber: '#9CA3AF',
    lineNumberActive: '#374151',
    accent: '#2563EB',
    surface: '#FFFFFF',
    surfaceBorder: '#E5E7EB',
    surfaceHover: '#F3F4F6',
    badge: '#2563EB',
    badgeFg: '#FFFFFF',
    error: '#DC2626',
    warning: '#D97706',
  },
  contrast: {
    selection: '#44475A',
    selectionHighlight: '#44475A88',
    lineNumber: '#6272A4',
    lineNumberActive: '#F8F8F2',
    accent: '#BD93F9',
    surface: '#282A36',
    surfaceBorder: '#44475A',
    surfaceHover: '#383A4A',
    badge: '#BD93F9',
    badgeFg: '#282A36',
    error: '#FF5555',
    warning: '#FFB86C',
  },
}
