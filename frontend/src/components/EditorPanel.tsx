import Editor, { loader } from '@monaco-editor/react'
import { Play } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { addHistoryEntry } from '../lib/editorHistory'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { useThemeStore } from '../store/themeStore'
import { CHART_THEMES } from '../chart/theme'
import {
  MONACO_RULES_BY_THEME,
  MONACO_UI_BY_THEME,
  type MonacoThemeId,
} from '../lib/monacoTheme'
import Button from './ui/Button'
import Input from './ui/Input'
import Modal from './ui/Modal'
import StrategyCompileStatusPanel from './strategyCompile/StrategyCompileStatusPanel'
import useStrategyCompileStatus from './strategyCompile/useStrategyCompileStatus'

const EditorHistoryModal = lazy(() => import('./EditorHistoryModal'))

loader.config({ paths: { vs: '/monaco/vs' } })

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

const scheduleIdleTask = (task: () => void, timeoutMs = 1200) => {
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

type MonacoApi = {
  editor: {
    setModelMarkers: (model: unknown, owner: string, markers: unknown[]) => void
  }
  MarkerSeverity: {
    Error: number
    Warning: number
    Hint: number
  }
}

type MonacoEditor = {
  getModel: () => unknown | null
  layout: (dimensions?: { width: number; height: number }) => void
}

type MonacoThemeBase = 'vs' | 'vs-dark' | 'hc-black'

const buildMonacoTheme = (themeId: string, base: MonacoThemeBase) => {
  const resolvedThemeId = (Object.prototype.hasOwnProperty.call(MONACO_UI_BY_THEME, themeId)
    ? themeId
    : 'dark-pro') as MonacoThemeId
  const theme = CHART_THEMES[resolvedThemeId] ?? CHART_THEMES['dark-pro']
  const ui = MONACO_UI_BY_THEME[resolvedThemeId] ?? MONACO_UI_BY_THEME['dark-pro']
  const background = theme.backgroundTop || theme.background
  const grid = theme.grid
  const strong = theme.textStrong
  const muted = theme.text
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
  const indentGuide = hexAlpha(grid, 0.5)
  const indentGuideActive = hexAlpha(accent, 0.6)
  const scrollbar = hexAlpha(muted, 0.18)
  const scrollbarHover = hexAlpha(muted, 0.32)
  const scrollbarActive = hexAlpha(muted, 0.48)
  const transparent = '#00000000'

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
      'editor.lineHighlightBackground': hexAlpha(grid, 0.6),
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
      'editorGutter.addedBackground': hexAlpha(accent, 0.5),
      'editorGutter.deletedBackground': hexAlpha(errorColor, 0.7),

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
      'minimapGutter.addedBackground': hexAlpha(accent, 0.5),
      'minimapGutter.modifiedBackground': hexAlpha(accent, 0.7),
      'minimapGutter.deletedBackground': hexAlpha(errorColor, 0.7),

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

export default function EditorPanel() {
  const {
    code,
    setCode,
    compileDiagnostics,
    scriptMetadata,
    setError,
    error,
    currentStrategy,
    setCurrentStrategy,
    strategies,
    setStrategies,
    activeEditorDialog,
    closeEditorDialog,
    isLoading,
    runMode,
    lastCompileKey,
  } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      compileDiagnostics: state.compileDiagnostics,
      scriptMetadata: state.scriptMetadata,
      setError: state.setError,
      error: state.error,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      activeEditorDialog: state.activeEditorDialog,
      closeEditorDialog: state.closeEditorDialog,
      isLoading: state.isLoading,
      runMode: state.runMode,
      lastCompileKey: state.lastCompileKey,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)
  const runRef = useRef<() => void>(() => {})
  const editorContainerRef = useRef<HTMLDivElement | null>(null)
  const languageFeaturesCleanupRef = useRef<(() => void) | null>(null)
  const [strategyName, setStrategyName] = useState('')
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)
  const compileStatus = useStrategyCompileStatus(
    currentStrategy ? { id: currentStrategy.id, name: currentStrategy.name } : null
  )
  
  const monacoTheme =
    themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'

  useEffect(() => {
    const monaco = monacoRef.current
    const editor = editorRef.current
    if (!monaco || !editor) return
    const model = editor.getModel()
    if (!model) return

    const markers = compileDiagnostics.map((diag) => ({
      severity:
        diag.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : diag.severity === 'warn' || diag.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Hint,
      message: diag.message,
      startLineNumber: diag.line || 1,
      startColumn: diag.col || 1,
      endLineNumber: diag.line || 1,
      endColumn: (diag.col || 1) + 1,
    }))

    monaco.editor.setModelMarkers(model, 'pine', markers)
  }, [compileDiagnostics])

  useEffect(() => {
    if (!isLoading && lastCompileKey) {
      setLastCompileAt(Date.now())
    }
  }, [isLoading, lastCompileKey])

  
  useEffect(() => {
    const element = editorContainerRef.current
    if (!element) return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      editorRef.current?.layout({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    return () => {
      languageFeaturesCleanupRef.current?.()
      languageFeaturesCleanupRef.current = null
      editorRef.current = null
      monacoRef.current = null
    }
  }, [])

  useEffect(() => {
    if (activeEditorDialog === 'save') {
      setStrategyName(currentStrategy?.name || '')
    }
  }, [activeEditorDialog, currentStrategy?.name])

  const handleSave = async () => {
    const name = strategyName || currentStrategy?.name || 'Untitled Strategy'
    try {
      const saved = await api.saveStrategy(name, code, currentStrategy?.id)
      setCurrentStrategy({
        id: saved.id,
        name: saved.name,
        code: saved.code,
        createdAt: saved.created_at,
        updatedAt: saved.updated_at,
      })
      const list = await api.listStrategies()
      setStrategies(
        list.map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          createdAt: s.created_at,
          updatedAt: s.updated_at,
        }))
      )
      addHistoryEntry({
        strategyId: saved.id,
        name: saved.name,
        version: saved.version,
        code: saved.code,
      })
      closeEditorDialog()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    }
  }

  const handleLoad = (strategy: (typeof strategies)[0]) => {
    setCode(strategy.code)
    setCurrentStrategy(strategy)
    closeEditorDialog()
  }

  const handleRunQuick = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'quick' })
  }, [])

  const handleRunFull = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }, [])

  useEffect(() => {
    runRef.current = handleRunQuick
  }, [handleRunQuick])

  const formatCompileAge = (timestamp: number | null) => {
    if (!timestamp) return 'Idle'
    const diffMs = Date.now() - timestamp
    const seconds = Math.floor(diffMs / 1000)
    if (seconds < 30) return 'just now'
    if (seconds < 60) return `${seconds}s ago`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    return `${hours}h ago`
  }

  const statusInfo = useMemo(() => {
    if (isLoading) {
      return {
        label: runMode === 'loaded' ? 'Full recalculate' : 'Quick backtest',
        tone: 'running',
        title:
          runMode === 'loaded'
            ? 'Full recalculate on loaded history in progress'
            : 'Quick compile/backtest in progress',
      }
    }
    if (error) {
      return { label: 'Error', tone: 'error', title: error }
    }
    const errorCount = compileDiagnostics.filter((diag) => diag.severity === 'error').length
    const warnCount = compileDiagnostics.filter(
      (diag) => diag.severity === 'warn' || diag.severity === 'warning'
    ).length
    if (errorCount > 0) {
      return { label: `${errorCount} errors`, tone: 'error', title: 'Compilation errors' }
    }
    if (warnCount > 0) {
      return { label: `${warnCount} warnings`, tone: 'warn', title: 'Compilation warnings' }
    }
    if (!lastCompileAt) {
      return { label: 'Idle', tone: 'ok', title: 'Idle' }
    }
    return {
      label: `Compiled ${formatCompileAge(lastCompileAt)}`,
      tone: 'ok',
      title: lastCompileAt ? 'Last compile' : 'Idle',
    }
  }, [compileDiagnostics, error, isLoading, lastCompileAt, runMode])

  
  return (
    <div className="h-full flex flex-col overflow-hidden bg-transparent">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-4">
        <div className="flex flex-wrap items-center gap-2 rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.38)] p-1.5">
          <div
            className={`rounded-2xl border px-3 py-2 text-[11px] font-medium ${
              statusInfo.tone === 'running'
                ? 'border-[hsl(var(--primary)/0.4)] text-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.12)]'
                : statusInfo.tone === 'error'
                  ? 'border-[hsl(var(--tv-red)/0.4)] text-[hsl(var(--tv-red))] bg-[hsl(var(--tv-red)/0.12)]'
                  : statusInfo.tone === 'warn'
                    ? 'border-[hsl(var(--tv-amber)/0.4)] text-[hsl(var(--tv-amber))] bg-[hsl(var(--tv-amber)/0.12)]'
                    : 'border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] bg-[hsl(var(--muted))]'
            }`}
            title={statusInfo.title}
          >
            {statusInfo.label}
          </div>
          <Button
            onClick={handleRunQuick}
            disabled={isLoading}
            variant="primary"
            size="sm"
            className="min-h-[38px] min-w-[102px] rounded-2xl px-4"
            title="Quick compile/backtest (Ctrl/Cmd+Enter)"
          >
            {isLoading ? (
              <span className="h-3.5 w-3.5 border-2 border-foreground/40 border-t-foreground rounded-full animate-spin" />
            ) : (
              <Play size={14} fill="currentColor" />
            )}
            {isLoading && runMode === 'quick' ? 'Quick...' : 'Compile'}
          </Button>
          <Button
            onClick={handleRunFull}
            disabled={isLoading}
            variant="secondary"
            size="sm"
            className="min-h-[38px] rounded-2xl px-4"
            title="Full backtest on loaded history"
          >
            {isLoading && runMode === 'loaded' ? 'Running...' : 'Full'}
          </Button>
        </div>
      </div>

      {(compileStatus.isLoading || compileStatus.error || compileStatus.status) ? (
        <div className="border-b border-border/50 px-4 py-3">
          <StrategyCompileStatusPanel
            title="Saved Strategy Compile Pipeline"
            status={compileStatus.status}
            artifacts={compileStatus.artifacts}
            isLoading={compileStatus.isLoading}
            error={compileStatus.error}
          />
        </div>
      ) : null}

      <div ref={editorContainerRef} className="flex-1 min-h-0 overflow-hidden">
        <Editor
          height="100%"
          width="100%"
          defaultLanguage="pine"
          theme={monacoTheme}
          value={code}
          onChange={(value) => setCode(value || '')}
          options={{
            minimap: { enabled: true, scale: 1 },
            fontSize: 13,
            fontFamily: 'Cascadia Code, Consolas, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: false,
            tabSize: 4,
            wordWrap: 'on',
            padding: { top: 20, bottom: 20 },
          }}
          beforeMount={(monaco) => {
            monaco.editor.defineTheme('tv-dark', buildMonacoTheme('dark-pro', 'vs-dark'))
            monaco.editor.defineTheme('tv-light', buildMonacoTheme('light-pro', 'vs'))
            monaco.editor.defineTheme('tv-contrast', buildMonacoTheme('contrast', 'hc-black'))

            // Register Pine Script language
            monaco.languages.register({ id: 'pine' })

            monaco.languages.setMonarchTokensProvider('pine', {
              keywords: [
                'if', 'else', 'for', 'while', 'to', 'by', 'in', 'and', 'or', 'not',
                'true', 'false', 'na', 'var', 'varip', 'import', 'export', 'switch',
                'strategy', 'indicator', 'library', 'type', 'method', 'enum',
              ],
              typeKeywords: [
                'int', 'float', 'bool', 'string', 'color', 'line', 'label', 'box',
                'table', 'array', 'matrix', 'map', 'series', 'simple', 'const',
              ],
              builtins: [
                'ta', 'math', 'str', 'array', 'matrix', 'map', 'request', 'ticker',
                'syminfo', 'timeframe', 'bar_index', 'close', 'open', 'high', 'low',
                'volume', 'time', 'hl2', 'hlc3', 'ohlc4', 'plot', 'plotshape',
                'plotchar', 'plotarrow', 'hline', 'fill', 'bgcolor', 'barcolor',
                'input', 'alert', 'log', 'runtime',
              ],
              operators: [
                '=', '>', '<', '!', '~', '?', ':', '==', '<=', '>=', '!=',
                '&&', '||', '++', '--', '+', '-', '*', '/', '&', '|', '^', '%',
                '<<', '>>', '>>>', '+=', '-=', '*=', '/=', '&=', '|=', '^=',
                '%=', '<<=', '>>=', '>>>=', ':=',
              ],
              symbols: /[=><!~?:&|+*/^%-]+/,
              tokenizer: {
                root: [
                  [/\/\/.*$/, 'comment'],
                  [/\/\*/, 'comment', '@comment'],
                  [/\/\/@.*$/, 'annotation'],
                  [/"([^"\\]|\\.)*$/, 'string.invalid'],
                  [/"/, 'string', '@string'],
                  [/'([^'\\]|\\.)*$/, 'string.invalid'],
                  [/'/, 'string', '@stringSingle'],
                  [/\d*\.\d+([eE][+-]?\d+)?/, 'number.float'],
                  [/\d+/, 'number'],
                  [/[a-zA-Z_]\w*/, {
                    cases: {
                      '@keywords': 'keyword',
                      '@typeKeywords': 'type',
                      '@builtins': 'variable.predefined',
                      '@default': 'identifier',
                    },
                  }],
                  [/@symbols/, {
                    cases: {
                      '@operators': 'operator',
                      '@default': '',
                    },
                  }],
                  [/[{}()[\]]/, '@brackets'],
                  [/[,.]/, 'delimiter'],
                ],
                comment: [
                  [/[^/*]+/, 'comment'],
                  [/\*\//, 'comment', '@pop'],
                  [/[/*]/, 'comment'],
                ],
                string: [
                  [/[^\\"]+/, 'string'],
                  [/\\./, 'string.escape'],
                  [/"/, 'string', '@pop'],
                ],
                stringSingle: [
                  [/[^\\']+/, 'string'],
                  [/\\./, 'string.escape'],
                  [/'/, 'string', '@pop'],
                ],
              },
            })
          }}
          onMount={(editor, monaco) => {
            editorRef.current = editor as MonacoEditor
            monacoRef.current = monaco as MonacoApi
            const container = editorContainerRef.current
            if (container) {
              const { width, height } = container.getBoundingClientRect()
              if (width > 0 && height > 0) {
                (editor as MonacoEditor).layout({ width, height })
              }
            }
            languageFeaturesCleanupRef.current?.()
            languageFeaturesCleanupRef.current = scheduleIdleTask(() => {
              void import('../lib/pineLanguage')
                .then(({ registerPineLanguageFeatures }) => {
                  if (monacoRef.current !== (monaco as MonacoApi)) {
                    return
                  }
                  registerPineLanguageFeatures(monaco)
                })
                .catch(() => {})
            })
            if (monaco?.KeyMod && monaco?.KeyCode && 'addCommand' in editor) {
              (editor as { addCommand: (binding: number, handler: () => void) => void }).addCommand(
                monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                () => runRef.current()
              )
            }
          }}
        />
      </div>

      <Modal
        open={activeEditorDialog === 'save'}
        onClose={closeEditorDialog}
        ariaLabelledBy="save-strategy-title"
        panelClassName="p-4 w-80"
      >
        <h3 id="save-strategy-title" className="font-bold mb-4">
          Save Strategy
        </h3>
        <Input
          type="text"
          value={strategyName}
          onChange={(e) => setStrategyName(e.target.value)}
          placeholder="Strategy name"
          className="mb-4"
          autoFocus
        />
        <div className="flex gap-2 justify-end">
          <Button onClick={closeEditorDialog} variant="secondary" size="sm">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="primary" size="sm">
            Save
          </Button>
        </div>
      </Modal>

      <Modal
        open={activeEditorDialog === 'load'}
        onClose={closeEditorDialog}
        ariaLabelledBy="load-strategy-title"
        panelClassName="p-4 w-96 max-h-96"
      >
        <h3 id="load-strategy-title" className="font-bold mb-4">
          Open Strategy
        </h3>
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {strategies.length === 0 ? (
            <p className="text-muted-foreground text-sm">No saved strategies</p>
          ) : (
            strategies.map((s) => (
                <Button
                  key={s.id}
                  onClick={() => handleLoad(s)}
                  variant="secondary"
                  size="sm"
                  className="w-full text-left justify-start items-start"
                  type="button"
                >
                  <div className="flex flex-col">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(s.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </Button>
              ))
            )}
          </div>
        <div className="flex justify-end mt-4">
          <Button onClick={closeEditorDialog} variant="secondary" size="sm">
            Cancel
          </Button>
        </div>
      </Modal>

      <Suspense fallback={null}>
        <EditorHistoryModal
          open={activeEditorDialog === 'history'}
          onClose={closeEditorDialog}
          monacoTheme={monacoTheme}
          currentCode={code}
          currentStrategyId={currentStrategy?.id}
          currentStrategyName={currentStrategy?.name}
          scriptTitle={scriptMetadata?.title}
        />
      </Suspense>
    </div>
  )
}
