export type ChartTheme = {
  background: string
  backgroundTop: string
  backgroundBottom: string
  surface: string
  grid: string
  axisBorder: string
  crosshair: string
  text: string
  textStrong: string
  up: string
  down: string
}

export const CHART_THEMES: Record<string, ChartTheme> = {
  'dark-pro': {
    background: '#0A0B0D',
    backgroundTop: '#0D0E12',
    backgroundBottom: '#0A0B0D',
    surface: '#131722',
    grid: '#1E222D',
    axisBorder: '#1E222D',
    crosshair: '#758696',
    text: '#787B86',
    textStrong: '#D1D4DC',
    up: '#089981',
    down: '#F23645',
  },
  'light-pro': {
    background: '#F7F8FA',
    backgroundTop: '#FFFFFF',
    backgroundBottom: '#F3F4F7',
    surface: '#FFFFFF',
    grid: '#E5E7EB',
    axisBorder: '#D1D5DB',
    crosshair: '#9CA3AF',
    text: '#4B5563',
    textStrong: '#111827',
    up: '#0F9D58',
    down: '#D93025',
  },
  contrast: {
    background: '#0B0E14',
    backgroundTop: '#101521',
    backgroundBottom: '#0B0E14',
    surface: '#151B28',
    grid: '#2C3547',
    axisBorder: '#2C3547',
    crosshair: '#F6C945',
    text: '#E5E7EB',
    textStrong: '#FFFFFF',
    up: '#00E676',
    down: '#FF5252',
  },
}

export let TV_THEME: ChartTheme = CHART_THEMES['dark-pro']

export const setChartTheme = (themeId: string) => {
  TV_THEME = CHART_THEMES[themeId] ?? CHART_THEMES['dark-pro']
}

export const FALLBACK_PALETTE = [
  '#2962FF',
  '#FF6D00',
  '#26A69A',
  '#EF5350',
  '#AB47BC',
  '#00BCD4',
  '#FDD835',
]

export const TV_THEME_FONT = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
