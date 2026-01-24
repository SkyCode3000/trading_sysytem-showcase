import Editor, { loader } from '@monaco-editor/react'
import { FolderOpen, Play, Save } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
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
    currentStrategy,
    setCurrentStrategy,
    strategies,
    setStrategies,
    isLoading,
    backtestEngine,
    setBacktestEngine,
  } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      compileDiagnostics: state.compileDiagnostics,
      scriptMetadata: state.scriptMetadata,
      setError: state.setError,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      isLoading: state.isLoading,
      backtestEngine: state.backtestEngine,
      setBacktestEngine: state.setBacktestEngine,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)
  const [showSaveDialog, setShowSaveDialog] = useState(false)
  const [showLoadDialog, setShowLoadDialog] = useState(false)
  const [strategyName, setStrategyName] = useState('')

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
          : diag.severity === 'warn'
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

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[hsl(var(--background))]">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs text-muted-foreground">Pine Editor</span>
          <span className="text-foreground text-xs truncate max-w-[200px]">
            {scriptMetadata?.title || 'Untitled Script'}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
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
          <div className="w-px h-5 bg-border mx-1" />
          <Select
            value={backtestEngine}
            onChange={(e) => setBacktestEngine(e.target.value as 'cpu' | 'gpu' | 'auto')}
            className="px-2 py-1 text-xs"
            title="Backtest engine"
          >
            <option value="cpu">CPU</option>
            <option value="gpu">GPU</option>
            <option value="auto">Auto</option>
          </Select>
          <Button onClick={handleRun} disabled={isLoading} variant="primary" size="sm">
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
            minimap: { enabled: false },
            fontSize: 14,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 4,
            wordWrap: 'on',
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
    </div>
  )
}
