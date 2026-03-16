import Editor, { loader } from '@monaco-editor/react'
import { FolderOpen, History, Play, Save } from 'lucide-react'
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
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
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'
import Select from './ui/Select'

const EditorHistoryModal = lazy(() => import('./EditorHistoryModal'))

loader.config({ paths: { vs: '/monaco/vs' } })

const withAlpha = (color: string, alpha: number) => {
  const normalized = Math.min(Math.max(alpha, 0), 1)
  if (color.startsWith('#')) {
    const hex = color.slice(1)
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      if ([r, g, b].every(Number.isFinite)) {
        return `rgba(${r}, ${g}, ${b}, ${normalized})`
      }
    }
  }
  const match = color.match(/^rgba?\(([^)]+)\)$/i)
  if (!match) return color
  const parts = match[1].split(',').map((part) => Number(part.trim()))
  if (parts.length < 3 || parts.slice(0, 3).some((part) => !Number.isFinite(part))) {
    return color
  }
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${normalized})`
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
}

type MonacoThemeBase = 'vs' | 'vs-dark' | 'hc-black'

const buildMonacoTheme = (themeId: string, base: MonacoThemeBase) => {
  const resolvedThemeId = (Object.prototype.hasOwnProperty.call(MONACO_UI_BY_THEME, themeId)
    ? themeId
    : 'dark-pro') as MonacoThemeId
  const theme = CHART_THEMES[resolvedThemeId] ?? CHART_THEMES['dark-pro']
  const ui = MONACO_UI_BY_THEME[resolvedThemeId] ?? MONACO_UI_BY_THEME['dark-pro']
  const background = theme.backgroundTop || theme.background
  const surface = theme.surface
  const grid = theme.grid
  const strong = theme.textStrong
  const selection = ui.selection
  const selectionHighlight = ui.selectionHighlight
  const indentGuide = withAlpha(grid, 0.7)
  const indentGuideActive = withAlpha(grid, 1)
  const scrollbar = withAlpha(grid, 0.5)
  const scrollbarHover = withAlpha(grid, 0.7)
  const scrollbarActive = withAlpha(grid, 0.9)
  const lineNumber = ui.lineNumber
  const lineNumberActive = ui.lineNumberActive
  const transparent = '#00000000'

  const rules = MONACO_RULES_BY_THEME[resolvedThemeId] ?? MONACO_RULES_BY_THEME['dark-pro']

  return {
    base,
    inherit: true,
    rules,
    colors: {
      'editor.background': background,
      'editor.foreground': strong,
      'editor.lineHighlightBackground': grid,
      'editor.selectionBackground': selection,
      'editor.inactiveSelectionBackground': selectionHighlight,
      'editorCursor.foreground': strong,
      'editorLineNumber.foreground': lineNumber,
      'editorLineNumber.activeForeground': lineNumberActive,
      'editor.selectionHighlightBackground': selectionHighlight,
      'editor.selectionHighlightBorder': transparent,
      'editor.wordHighlightBackground': selectionHighlight,
      'editor.wordHighlightStrongBackground': selection,
      'editor.wordHighlightBorder': transparent,
      'editor.wordHighlightStrongBorder': transparent,
      'editor.wordHighlightTextBackground': selectionHighlight,
      'editor.wordHighlightTextBorder': transparent,
      'editor.symbolHighlightBackground': selectionHighlight,
      'editor.symbolHighlightBorder': transparent,
      'editor.findMatchBackground': selection,
      'editor.findMatchHighlightBackground': selectionHighlight,
      'editor.findRangeHighlightBackground': selectionHighlight,
      'editor.findMatchBorder': transparent,
      'editor.findMatchHighlightBorder': transparent,
      'editor.findRangeHighlightBorder': transparent,
      'editor.rangeHighlightBackground': selectionHighlight,
      'editor.rangeHighlightBorder': transparent,
      'editor.hoverHighlightBackground': selectionHighlight,
      'editorIndentGuide.background': indentGuide,
      'editorIndentGuide.activeBackground': indentGuideActive,
      'editorWidget.background': surface,
      'editorWidget.border': grid,
      'editorSuggestWidget.background': surface,
      'editorSuggestWidget.border': grid,
      'editorSuggestWidget.selectedBackground': indentGuide,
      'scrollbarSlider.background': scrollbar,
      'scrollbarSlider.hoverBackground': scrollbarHover,
      'scrollbarSlider.activeBackground': scrollbarActive,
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
    isLoading,
    runMode,
    runStartedAt,
    runBarsCount,
    lastCompileKey,
    backtestEngine,
    setBacktestEngine,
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
      isLoading: state.isLoading,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
      runBarsCount: state.runBarsCount,
      lastCompileKey: state.lastCompileKey,
      backtestEngine: state.backtestEngine,
      setBacktestEngine: state.setBacktestEngine,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)
  const runRef = useRef<() => void>(() => {})
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showLoadDialog, setShowLoadDialog] = useState(false)
  const [showHistoryDialog, setShowHistoryDialog] = useState(false)
  const [strategyName, setStrategyName] = useState('')
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())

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
    if (!isLoading) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 200)
    return () => window.clearInterval(timer)
  }, [isLoading])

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
      setShowSaveDialog(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    }
  }

  const handleLoad = (strategy: (typeof strategies)[0]) => {
    setCode(strategy.code)
    setCurrentStrategy(strategy)
    setShowLoadDialog(false)
  }

  const handleRunQuick = async () => {
    await runBacktest({ forceCompile: true, historyScope: 'quick' })
  }

  const handleRunFull = async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }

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

  const progressInfo = useMemo(() => {
    if (!isLoading) return null
    const startedAt = runStartedAt ?? now
    const elapsedMs = Math.max(0, now - startedAt)
    const isFull = runMode === 'loaded'
    const expectedMs = isFull ? 45000 : 8000
    const softCap = isFull ? 96 : 92
    return {
      elapsedLabel: `${(elapsedMs / 1000).toFixed(1)}s`,
      progress: Math.max(6, Math.min(softCap, (elapsedMs / expectedMs) * softCap)),
      barsLabel: typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : '',
    }
  }, [isLoading, now, runBarsCount, runMode, runStartedAt])

  return (
    <div className="h-full flex flex-col overflow-hidden bg-transparent">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-4">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="truncate text-lg font-semibold text-foreground">
              {scriptMetadata?.title || 'Untitled Script'}
            </span>
            <span className="surface-chip">Pine editor</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton
            icon={<FolderOpen size={16} />}
            onClick={() => setShowLoadDialog(true)}
            title="Open Strategy"
          />
          <IconButton
            icon={<Save size={16} />}
            onClick={() => {
              setStrategyName(currentStrategy?.name || '')
              setShowSaveDialog(true)
            }}
            title="Save Strategy"
          />
          <IconButton
            icon={<History size={16} />}
            onClick={() => setShowHistoryDialog(true)}
            title="History"
          />
          <div className="w-px h-5 bg-border mx-1" />
          <Select
            value={backtestEngine}
            onChange={(e) => setBacktestEngine(e.target.value as 'cpu' | 'gpu' | 'auto')}
            className="px-3 py-2 text-xs"
            title="Backtest engine"
          >
            <option value="cpu">CPU</option>
            <option value="gpu">GPU</option>
            <option value="auto">Auto</option>
          </Select>
          <div
            className={`rounded-full border px-3 py-2 text-[11px] font-medium ${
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
            size="md"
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
            size="md"
            title="Full backtest on loaded history"
          >
            {isLoading && runMode === 'loaded' ? 'Running...' : 'Full'}
          </Button>
        </div>
      </div>

      {progressInfo && (
        <div className="border-b border-border/60 px-4 py-2">
          <div className="mb-1 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>{runMode === 'loaded' ? 'Full recalculate progress' : 'Quick backtest progress'}</span>
            <span>
              {progressInfo.barsLabel ? `${progressInfo.barsLabel} • ` : ''}
              {progressInfo.elapsedLabel}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.9)]">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))] transition-[width] duration-200"
              style={{ width: `${progressInfo.progress}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden">
        <Editor
          height="100%"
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
            automaticLayout: true,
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
            void import('../lib/pineLanguage')
              .then(({ registerPineLanguageFeatures }) => registerPineLanguageFeatures(monaco))
              .catch(() => {})
            if (monaco?.KeyMod && monaco?.KeyCode && 'addCommand' in editor) {
              ;(editor as { addCommand: (binding: number, handler: () => void) => void }).addCommand(
                monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                () => runRef.current()
              )
            }
          }}
        />
      </div>

      <Modal
        open={showSaveDialog}
        onClose={() => setShowSaveDialog(false)}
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
          <Button onClick={() => setShowSaveDialog(false)} variant="secondary" size="sm">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="primary" size="sm">
            Save
          </Button>
        </div>
      </Modal>

      <Modal
        open={showLoadDialog}
        onClose={() => setShowLoadDialog(false)}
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
          <Button onClick={() => setShowLoadDialog(false)} variant="secondary" size="sm">
            Cancel
          </Button>
        </div>
      </Modal>

      <Suspense fallback={null}>
        <EditorHistoryModal
          open={showHistoryDialog}
          onClose={() => setShowHistoryDialog(false)}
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
