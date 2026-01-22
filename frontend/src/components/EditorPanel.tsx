import Editor, { loader } from '@monaco-editor/react'
import { useEffect, useRef } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { useThemeStore } from '../store/themeStore'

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

export default function EditorPanel() {
  const {
    code,
    setCode,
    inputsSchema,
    inputValues,
    setInputValue,
    compileDiagnostics,
    scriptMetadata,
  } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      inputsSchema: state.inputsSchema,
      inputValues: state.inputValues,
      setInputValue: state.setInputValue,
      compileDiagnostics: state.compileDiagnostics,
      scriptMetadata: state.scriptMetadata,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)

  const monacoTheme =
    themeId === 'light-pro' ? 'vs' : themeId === 'contrast' ? 'hc-black' : 'tv-dark'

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

  return (
    <div className="h-full flex flex-col overflow-hidden bg-[#0D0E12]">
      {/* Title bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#1E222D] bg-[#131722]">
        <div className="flex items-center gap-2">
          <span className="text-[#D1D4DC] text-xs truncate max-w-[180px]">
            {scriptMetadata?.title || 'Untitled Script'}
          </span>
          <span className="text-[9px] px-1 py-0.5 bg-[#2962FF] text-white rounded flex-shrink-0">v5</span>
        </div>
        <button className="text-[11px] text-[#2962FF] hover:text-[#5B8DEF] flex-shrink-0">Publish script</button>
      </div>
      
      {/* Editor */}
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
            // Define TradingView dark theme
            monaco.editor.defineTheme('tv-dark', {
              base: 'vs-dark',
              inherit: true,
              rules: [
                { token: 'comment', foreground: '6A6E7A', fontStyle: 'italic' },
                { token: 'keyword', foreground: 'CC7832' },
                { token: 'type', foreground: '26A69A' },
                { token: 'variable.predefined', foreground: '2962FF' },
                { token: 'string', foreground: '6A8759' },
                { token: 'number', foreground: '6897BB' },
                { token: 'number.float', foreground: '6897BB' },
                { token: 'operator', foreground: 'D1D4DC' },
                { token: 'identifier', foreground: 'D1D4DC' },
                { token: 'annotation', foreground: 'BBB529' },
              ],
              colors: {
                'editor.background': '#0D0E12',
                'editor.foreground': '#D1D4DC',
                'editor.lineHighlightBackground': '#1E222D',
                'editor.selectionBackground': '#264F78',
                'editorCursor.foreground': '#D1D4DC',
                'editorLineNumber.foreground': '#4E5258',
                'editorLineNumber.activeForeground': '#787B86',
                'editor.selectionHighlightBackground': '#264F7855',
                'editorIndentGuide.background': '#2A2E39',
                'editorIndentGuide.activeBackground': '#3D4148',
                'editorWidget.background': '#131722',
                'editorWidget.border': '#1E222D',
                'editorSuggestWidget.background': '#131722',
                'editorSuggestWidget.border': '#1E222D',
                'editorSuggestWidget.selectedBackground': '#2A2E39',
                'scrollbarSlider.background': '#2A2E3980',
                'scrollbarSlider.hoverBackground': '#3D414880',
                'scrollbarSlider.activeBackground': '#787B8680',
              },
            })
            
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
              symbols: /[=><!~?:&|+\-*\/\^%]+/,
              tokenizer: {
                root: [
                  [/\/\/.*$/, 'comment'],
                  [/\/\*/, 'comment', '@comment'],
                  [/\/\/@.*$/, 'annotation'],
                  [/"([^"\\]|\\.)*$/, 'string.invalid'],
                  [/"/, 'string', '@string'],
                  [/'([^'\\]|\\.)*$/, 'string.invalid'],
                  [/'/, 'string', '@stringSingle'],
                  [/\d*\.\d+([eE][\-+]?\d+)?/, 'number.float'],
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
                  [/[{}()\[\]]/, '@brackets'],
                  [/[,.]/, 'delimiter'],
                ],
                comment: [
                  [/[^\/*]+/, 'comment'],
                  [/\*\//, 'comment', '@pop'],
                  [/[\/*]/, 'comment'],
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
      {/* Inputs section */}
      {inputsSchema.length > 0 && (
        <div className="border-t border-[#2A2E39] p-3 max-h-48 overflow-y-auto">
          <div className="space-y-2">
            {inputsSchema.map((input) => {
              const value = inputValues[input.id] ?? input.default
              if (input.options && input.options.length > 0) {
                return (
                  <label key={input.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[#787B86]">{input.id}</span>
                    <select
                      value={String(value ?? '')}
                      onChange={(e) => setInputValue(input.id, e.target.value)}
                      className="bg-[#2A2E39] text-[#D1D4DC] px-2 py-1 rounded text-xs outline-none"
                    >
                      {input.options.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </label>
                )
              }
              if (input.type === 'bool') {
                return (
                  <label key={input.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[#787B86]">{input.id}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => setInputValue(input.id, e.target.checked)}
                      className="accent-[#2962FF]"
                    />
                  </label>
                )
              }
              return (
                <label key={input.id} className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-[#787B86]">{input.id}</span>
                  <input
                    type={input.type === 'string' ? 'text' : 'number'}
                    value={value === null || value === undefined ? '' : String(value)}
                    min={input.min}
                    max={input.max}
                    step={input.step}
                    onChange={(e) => {
                      const raw = e.target.value
                      if (input.type === 'int' || input.type === 'float') {
                        const num = raw === '' ? '' : Number(raw)
                        setInputValue(input.id, num)
                      } else {
                        setInputValue(input.id, raw)
                      }
                    }}
                    className="bg-[#2A2E39] text-[#D1D4DC] px-2 py-1 rounded text-xs w-24 outline-none"
                  />
                </label>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
