import Editor from '@monaco-editor/react'
import { useAppStore } from '../store/appStore'

export default function EditorPanel() {
  const { code, setCode, inputsSchema, inputValues, setInputValue } = useAppStore()

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-hidden">
        <Editor
          height="100%"
          defaultLanguage="pine"
          theme="vs-dark"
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
        />
      </div>
      <div className="border-t border-border p-3 max-h-56 overflow-y-auto">
        <div className="text-xs uppercase tracking-wide text-muted-foreground mb-2">Inputs</div>
        {inputsSchema.length === 0 ? (
          <div className="text-sm text-muted-foreground">No inputs detected</div>
        ) : (
          <div className="space-y-2">
            {inputsSchema.map((input) => {
              const value = inputValues[input.id] ?? input.default
              if (input.options && input.options.length > 0) {
                return (
                  <label key={input.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">{input.id}</span>
                    <select
                      value={String(value ?? '')}
                      onChange={(e) => setInputValue(input.id, e.target.value)}
                      className="bg-secondary text-foreground px-2 py-1 rounded-md border border-border text-sm"
                    >
                      {input.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </label>
                )
              }
              if (input.type === 'bool') {
                return (
                  <label key={input.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">{input.id}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => setInputValue(input.id, e.target.checked)}
                    />
                  </label>
                )
              }
              return (
                <label key={input.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">{input.id}</span>
                  <input
                    type={input.type === 'string' ? 'text' : 'number'}
                    value={value ?? ''}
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
                    className="bg-secondary text-foreground px-2 py-1 rounded-md border border-border text-sm w-32"
                  />
                </label>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
