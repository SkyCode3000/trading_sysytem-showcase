import Editor, { DiffEditor, loader } from '@monaco-editor/react'
import { FolderOpen, History, Play, Save } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { addHistoryEntry, buildHistoryLabel, listHistoryEntries, type StrategyHistoryEntry } from '../lib/editorHistory'
import { registerPineLanguageFeatures } from '../lib/pineLanguage'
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
import { withAlpha } from './chartCanvas/helpers'

loader.config({ paths: { vs: '/monaco/vs' } })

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
  const [historyEntries, setHistoryEntries] = useState<StrategyHistoryEntry[]>([])
  const [historyFromId, setHistoryFromId] = useState('current')
  const [historyToId, setHistoryToId] = useState('current')
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)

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
    if (!showHistoryDialog) return
    const entries = listHistoryEntries(
      currentStrategy?.id ?? null,
      currentStrategy?.name ?? scriptMetadata?.title ?? 'Unsaved'
    )
    setHistoryEntries(entries)
    const defaultTo = entries[0]?.id ?? 'current'
    setHistoryFromId('current')
    setHistoryToId(defaultTo)
  }, [showHistoryDialog, currentStrategy?.id, currentStrategy?.name, scriptMetadata?.title])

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
      const nextHistory = addHistoryEntry({
        strategyId: saved.id,
        name: saved.name,
        version: saved.version,
        code: saved.code,
      })
      if (showHistoryDialog) {
        setHistoryEntries(nextHistory)
      }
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

  const handleRun = async () => {
    await runBacktest()
  }

  useEffect(() => {
    runRef.current = handleRun
  }, [handleRun])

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
      return { label: 'Running', tone: 'running', title: 'Compile/backtest in progress' }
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
  }, [compileDiagnostics, error, isLoading, lastCompileAt])

  const historyOptions = useMemo(() => {
    const currentLabel = currentStrategy?.name ? `Current (${currentStrategy.name})` : 'Current (unsaved)'
    const currentEntry = { id: 'current', label: currentLabel, code }
    const saved = historyEntries.map((entry) => ({
      id: entry.id,
      label: buildHistoryLabel(entry),
      code: entry.code,
    }))
    return [currentEntry, ...saved]
  }, [code, currentStrategy?.name, historyEntries])

  const historyLookup = useMemo(
    () => new Map(historyOptions.map((entry) => [entry.id, entry])),
    [historyOptions]
  )
  const historyFrom = historyLookup.get(historyFromId) ?? historyOptions[0]
  const historyTo = historyLookup.get(historyToId) ?? historyOptions[0]

  return (
    <div className="h-full flex flex-col overflow-hidden bg-transparent">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-4">
        <div className="min-w-0">
          <div className="section-kicker">Strategy authoring</div>
          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2">
            <span className="truncate text-lg font-semibold text-foreground">
              {scriptMetadata?.title || 'Untitled Script'}
            </span>
            <span className="surface-chip">Pine editor</span>
          </div>
          <div className="mt-2 text-xs text-muted-foreground">
            Edit code, compare versions and compile directly into the active chart context.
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
            onClick={handleRun}
            disabled={isLoading}
            variant="primary"
            size="md"
            title="Compile (Ctrl/Cmd+Enter)"
          >
            {isLoading ? (
              <span className="h-3.5 w-3.5 border-2 border-foreground/40 border-t-foreground rounded-full animate-spin" />
            ) : (
              <Play size={14} fill="currentColor" />
            )}
            {isLoading ? 'Running...' : 'Compile'}
          </Button>
        </div>
      </div>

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

            registerPineLanguageFeatures(monaco)
          }}
          onMount={(editor, monaco) => {
            editorRef.current = editor as MonacoEditor
            monacoRef.current = monaco as MonacoApi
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

      <Modal
        open={showHistoryDialog}
        onClose={() => setShowHistoryDialog(false)}
        ariaLabelledBy="history-title"
        panelClassName="p-4 w-[95vw] max-w-5xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 mb-3">
          <div>
            <h3 id="history-title" className="font-bold">
              Strategy history
            </h3>
            <p className="text-xs text-muted-foreground">
              Compare saved versions with your current draft.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">From</span>
              <Select
                value={historyFromId}
                onChange={(e) => setHistoryFromId(e.target.value)}
                className="px-2 py-1 text-xs"
              >
                {historyOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">To</span>
              <Select
                value={historyToId}
                onChange={(e) => setHistoryToId(e.target.value)}
                className="px-2 py-1 text-xs"
              >
                {historyOptions.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        {historyEntries.length === 0 ? (
          <div className="text-sm text-muted-foreground">
            No saved versions yet. Save the strategy to start building history.
          </div>
        ) : (
          <div className="h-[420px] border border-border rounded overflow-hidden">
            <DiffEditor
              height="100%"
              original={historyFrom?.code ?? ''}
              modified={historyTo?.code ?? ''}
              language="pine"
              theme={monacoTheme}
              options={{
                readOnly: true,
                renderSideBySide: true,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                wordWrap: 'on',
              }}
            />
          </div>
        )}

        <div className="flex items-center justify-between mt-4">
          <span className="text-xs text-muted-foreground">
            History is stored locally in this browser.
          </span>
          <Button onClick={() => setShowHistoryDialog(false)} variant="secondary" size="sm">
            Close
          </Button>
        </div>
      </Modal>
    </div>
  )
}
