export interface ThemeDefinition {
  id: string
  label: string
}

export const THEMES: ThemeDefinition[] = [
  { id: 'dark-pro', label: 'Dark Pro' },
  { id: 'light-pro', label: 'Light Pro' },
  { id: 'contrast', label: 'Contrast' },
]

export const DEFAULT_THEME_ID = 'dark-pro'
