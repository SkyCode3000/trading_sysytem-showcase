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
    { token: 'comment', foreground: '5C6370', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'C678DD' },
    { token: 'type', foreground: '56B6C2' },
    { token: 'variable.predefined', foreground: '61AFEF' },
    { token: 'string', foreground: '98C379' },
    { token: 'number', foreground: 'D19A66' },
    { token: 'number.float', foreground: 'D19A66' },
    { token: 'operator', foreground: '56B6C2' },
    { token: 'identifier', foreground: 'ABB2BF' },
    { token: 'annotation', foreground: 'E5C07B', fontStyle: 'bold' },
    { token: 'delimiter', foreground: 'ABB2BF' },
    { token: '', foreground: 'ABB2BF' },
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
    selection: '#3E4A5A',
    selectionHighlight: '#3E4A5A66',
    lineNumber: '#4B5263',
    lineNumberActive: '#ABB2BF',
    accent: '#528BFF',
    surface: '#21252B',
    surfaceBorder: '#181A1F',
    surfaceHover: '#2C313C',
    badge: '#528BFF',
    badgeFg: '#FFFFFF',
    error: '#E06C75',
    warning: '#E5C07B',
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
