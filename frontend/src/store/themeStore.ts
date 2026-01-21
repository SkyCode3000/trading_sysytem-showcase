import { create } from 'zustand'
import { api } from '../lib/api'
import { DEFAULT_THEME_ID, THEMES, type ThemeDefinition } from '../lib/themes'
import { setChartTheme } from '../chart/theme'

interface ThemeState {
  themeId: string
  themes: ThemeDefinition[]
  isReady: boolean
  applyTheme: (themeId: string) => void
  initialize: () => Promise<void>
  setTheme: (themeId: string) => Promise<void>
}

const applyThemeId = (themeId: string) => {
  if (typeof document === 'undefined') return
  document.documentElement.setAttribute('data-theme', themeId)
  setChartTheme(themeId)
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  themeId: DEFAULT_THEME_ID,
  themes: THEMES,
  isReady: false,
  applyTheme: (themeId) => {
    applyThemeId(themeId)
    set({ themeId })
  },
  initialize: async () => {
    try {
      const profile = await api.getProfile()
      const nextTheme = profile.theme_id || DEFAULT_THEME_ID
      applyThemeId(nextTheme)
      set({ themeId: nextTheme, isReady: true })
    } catch {
      applyThemeId(DEFAULT_THEME_ID)
      set({ themeId: DEFAULT_THEME_ID, isReady: true })
    }
  },
  setTheme: async (themeId) => {
    const valid = get().themes.some((theme) => theme.id === themeId)
    const nextTheme = valid ? themeId : DEFAULT_THEME_ID
    applyThemeId(nextTheme)
    set({ themeId: nextTheme })
    try {
      await api.updateProfile({ theme_id: nextTheme })
    } catch {
      // Keep local theme if persistence fails.
    }
  },
}))
