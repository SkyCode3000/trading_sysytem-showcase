import { CHART_THEMES } from '../../chart/theme'
import {
  MONACO_RULES_BY_THEME,
  MONACO_UI_BY_THEME,
  type MonacoThemeId,
} from '../../lib/monacoTheme'

export type MonacoApi = {
  editor: {
    setModelMarkers: (model: unknown, owner: string, markers: unknown[]) => void
  }
  MarkerSeverity: {
    Error: number
    Warning: number
    Hint: number
  }
}

export type MonacoEditor = {
  getModel: () => unknown | null
  layout: (dimensions?: { width: number; height: number }) => void
}

type MonacoThemeBase = 'vs' | 'vs-dark' | 'hc-black'

const hexAlpha = (color: string, alpha: number): string => {
  const a = Math.round(Math.min(Math.max(alpha, 0), 1) * 255)
  const aa = a.toString(16).padStart(2, '0')
  if (color.startsWith('#')) {
    const hex = color.slice(1)
    if (hex.length === 6) return `#${hex}${aa}`
    if (hex.length === 8) return `#${hex.slice(0, 6)}${aa}`
  }
  return color
}

export const scheduleIdleTask = (task: () => void, timeoutMs = 1200) => {
  const view = window as Window & {
    requestIdleCallback?: (
      callback: IdleRequestCallback,
      options?: IdleRequestOptions
    ) => number
    cancelIdleCallback?: (handle: number) => void
  }

  if (typeof view.requestIdleCallback === 'function') {
    const handle = view.requestIdleCallback(() => task(), { timeout: timeoutMs })
    return () => view.cancelIdleCallback?.(handle)
  }

  const handle = window.setTimeout(task, 220)
  return () => window.clearTimeout(handle)
}

export const buildMonacoTheme = (themeId: string, base: MonacoThemeBase) => {
  const resolvedThemeId = (Object.prototype.hasOwnProperty.call(MONACO_UI_BY_THEME, themeId)
    ? themeId
    : 'dark-pro') as MonacoThemeId
  const theme = CHART_THEMES[resolvedThemeId] ?? CHART_THEMES['dark-pro']
  const ui = MONACO_UI_BY_THEME[resolvedThemeId] ?? MONACO_UI_BY_THEME['dark-pro']
  const useTradingViewDarkPalette = resolvedThemeId === 'dark-pro'
  const background = useTradingViewDarkPalette ? '#000000' : theme.backgroundTop || theme.background
  const upColor = theme.up
  const downColor = theme.down
  const grid = useTradingViewDarkPalette ? '#2F2F2F' : theme.grid
  const strong = useTradingViewDarkPalette ? '#D8D8D8' : theme.textStrong
  const muted = useTradingViewDarkPalette ? '#7A7A7A' : theme.text
  const selection = ui.selection
  const selectionHighlight = ui.selectionHighlight
  const surface = ui.surface
  const surfaceBorder = ui.surfaceBorder
  const surfaceHover = ui.surfaceHover
  const accent = ui.accent
  const lineNumber = ui.lineNumber
  const lineNumberActive = ui.lineNumberActive
  const errorColor = ui.error
  const warningColor = ui.warning
  const githubDiffGreen = '#3fb950'
  const githubDiffGreenStrong = '#238636'
  const githubDiffRed = '#f85149'
  const githubDiffRedStrong = '#da3633'
  const indentGuide = hexAlpha(grid, 0.5)
  const indentGuideActive = hexAlpha(accent, 0.6)
  const scrollbar = hexAlpha(muted, 0.18)
  const scrollbarHover = hexAlpha(muted, 0.32)
  const scrollbarActive = hexAlpha(muted, 0.48)
  const transparent = '#00000000'
  const lineHighlight = useTradingViewDarkPalette
    ? hexAlpha('#17315F', 0.7)
    : hexAlpha(grid, 0.6)

  const rules = MONACO_RULES_BY_THEME[resolvedThemeId] ?? MONACO_RULES_BY_THEME['dark-pro']

  return {
    base,
    inherit: false,
    rules,
    colors: {
      // Editor core
      'editor.background': background,
      'editor.foreground': strong,
      'editorLineNumber.foreground': lineNumber,
      'editorLineNumber.activeForeground': lineNumberActive,
      'editorCursor.foreground': accent,
      'editorCursor.background': background,

      // Selection
      'editor.selectionBackground': selection,
      'editor.inactiveSelectionBackground': selectionHighlight,
      'editor.selectionHighlightBackground': selectionHighlight,
      'editor.selectionHighlightBorder': transparent,

      // Line highlight
      'editor.lineHighlightBackground': lineHighlight,
      'editor.lineHighlightBorder': transparent,

      // Word / symbol highlights
      'editor.wordHighlightBackground': selectionHighlight,
      'editor.wordHighlightStrongBackground': selection,
      'editor.wordHighlightBorder': transparent,
      'editor.wordHighlightStrongBorder': transparent,
      'editor.symbolHighlightBackground': selectionHighlight,
      'editor.symbolHighlightBorder': transparent,

      // Find / range
      'editor.findMatchBackground': hexAlpha(accent, 0.35),
      'editor.findMatchHighlightBackground': hexAlpha(accent, 0.18),
      'editor.findRangeHighlightBackground': hexAlpha(accent, 0.12),
      'editor.findMatchBorder': hexAlpha(accent, 0.8),
      'editor.findMatchHighlightBorder': transparent,
      'editor.findRangeHighlightBorder': transparent,
      'editor.rangeHighlightBackground': hexAlpha(accent, 0.08),
      'editor.rangeHighlightBorder': transparent,
      'editor.hoverHighlightBackground': selectionHighlight,

      // Indent guides
      'editorIndentGuide.background': indentGuide,
      'editorIndentGuide.activeBackground': indentGuideActive,
      'editorIndentGuide.background1': indentGuide,
      'editorIndentGuide.activeBackground1': indentGuideActive,

      // Bracket match
      'editorBracketMatch.background': hexAlpha(accent, 0.2),
      'editorBracketMatch.border': hexAlpha(accent, 0.6),

      // Bracket pair colorization (use neutral colors, not red/green)
      'editorBracketHighlight.foreground1': accent,
      'editorBracketHighlight.foreground2': warningColor,
      'editorBracketHighlight.foreground3': hexAlpha(strong, 0.7),
      'editorBracketHighlight.foreground4': accent,
      'editorBracketHighlight.foreground5': warningColor,
      'editorBracketHighlight.foreground6': hexAlpha(strong, 0.7),
      'editorBracketHighlight.unexpectedBracket.foreground': errorColor,

      // Squiggles
      'editorError.foreground': errorColor,
      'editorError.border': transparent,
      'editorWarning.foreground': warningColor,
      'editorWarning.border': transparent,
      'editorInfo.foreground': accent,
      'editorInfo.border': transparent,
      'editorHint.foreground': hexAlpha(strong, 0.5),

      // Overview ruler
      'editorOverviewRuler.border': transparent,
      'editorOverviewRuler.selectionHighlightForeground': selection,
      'editorOverviewRuler.wordHighlightForeground': selectionHighlight,
      'editorOverviewRuler.wordHighlightStrongForeground': selection,
      'editorOverviewRuler.findMatchForeground': hexAlpha(accent, 0.5),
      'editorOverviewRuler.errorForeground': errorColor,
      'editorOverviewRuler.warningForeground': warningColor,
      'editorOverviewRuler.infoForeground': accent,
      'editorOverviewRuler.currentContentForeground': accent,

      // Gutter / decorations
      'editorGutter.background': background,
      'editorGutter.modifiedBackground': hexAlpha(accent, 0.7),
      'editorGutter.addedBackground': hexAlpha(upColor, 0.22),
      'editorGutter.deletedBackground': hexAlpha(downColor, 0.24),

      // Diff editor
      'diffEditor.insertedTextBackground': hexAlpha(githubDiffGreen, 0.24),
      'diffEditor.removedTextBackground': hexAlpha(githubDiffRed, 0.24),
      'diffEditor.insertedLineBackground': hexAlpha(githubDiffGreenStrong, 0.15),
      'diffEditor.removedLineBackground': hexAlpha(githubDiffRedStrong, 0.15),
      'diffEditorGutter.insertedLineBackground': hexAlpha(githubDiffGreenStrong, 0.3),
      'diffEditorGutter.removedLineBackground': hexAlpha(githubDiffRedStrong, 0.3),
      'diffEditorOverview.insertedForeground': transparent,
      'diffEditorOverview.removedForeground': transparent,
      'diffEditor.diagonalFill': transparent,

      // Widgets
      'editorWidget.background': surface,
      'editorWidget.foreground': strong,
      'editorWidget.border': surfaceBorder,
      'editorWidget.resizeBorder': accent,

      // Suggest widget
      'editorSuggestWidget.background': surface,
      'editorSuggestWidget.border': surfaceBorder,
      'editorSuggestWidget.foreground': strong,
      'editorSuggestWidget.selectedBackground': surfaceHover,
      'editorSuggestWidget.selectedForeground': strong,
      'editorSuggestWidget.highlightForeground': accent,
      'editorSuggestWidget.focusHighlightForeground': accent,

      // Hover widget
      'editorHoverWidget.background': surface,
      'editorHoverWidget.border': surfaceBorder,
      'editorHoverWidget.foreground': strong,
      'editorHoverWidget.statusBarBackground': surfaceHover,

      // Parameter hint
      'editorHint.background': surface,

      // Peek view
      'peekView.border': hexAlpha(accent, 0.6),
      'peekViewEditor.background': hexAlpha(surface, 0.9),
      'peekViewEditor.matchHighlightBackground': hexAlpha(accent, 0.25),
      'peekViewResult.background': surface,
      'peekViewResult.matchHighlightBackground': hexAlpha(accent, 0.2),
      'peekViewResult.selectionBackground': surfaceHover,
      'peekViewTitle.background': surface,
      'peekViewTitleDescription.foreground': muted,
      'peekViewTitleLabel.foreground': strong,

      // Minimap
      'minimap.background': background,
      'minimap.selectionHighlight': selection,
      'minimap.errorHighlight': errorColor,
      'minimap.warningHighlight': warningColor,
      'minimap.findMatchHighlight': hexAlpha(accent, 0.5),
      'minimapSlider.background': scrollbar,
      'minimapSlider.hoverBackground': scrollbarHover,
      'minimapSlider.activeBackground': scrollbarActive,
      'minimapGutter.addedBackground': hexAlpha(githubDiffGreen, 0.85),
      'minimapGutter.modifiedBackground': hexAlpha(accent, 0.7),
      'minimapGutter.deletedBackground': hexAlpha(githubDiffRed, 0.85),

      // Scrollbar
      'scrollbar.shadow': transparent,
      'scrollbarSlider.background': scrollbar,
      'scrollbarSlider.hoverBackground': scrollbarHover,
      'scrollbarSlider.activeBackground': scrollbarActive,

      // Focus border
      'focusBorder': hexAlpha(accent, 0.6),

      // Input (find widget etc)
      'input.background': surfaceHover,
      'input.border': surfaceBorder,
      'input.foreground': strong,
      'input.placeholderForeground': muted,
      'inputOption.activeBackground': hexAlpha(accent, 0.2),
      'inputOption.activeForeground': strong,
      'inputOption.activeBorder': hexAlpha(accent, 0.6),
    },
  }
}
