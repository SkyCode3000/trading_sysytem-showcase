import type { Monaco } from '@monaco-editor/react'

const PINE_KEYWORDS = [
  'if', 'else', 'for', 'while', 'to', 'by', 'in', 'and', 'or', 'not',
  'true', 'false', 'na', 'var', 'varip', 'import', 'export', 'switch',
  'strategy', 'indicator', 'library', 'type', 'method', 'enum',
]

const PINE_TYPE_KEYWORDS = [
  'int', 'float', 'bool', 'string', 'color', 'line', 'label', 'box',
  'table', 'array', 'matrix', 'map', 'series', 'simple', 'const',
]

const PINE_BUILTINS = [
  'ta', 'math', 'str', 'array', 'matrix', 'map', 'request', 'ticker',
  'syminfo', 'timeframe', 'bar_index', 'close', 'open', 'high', 'low',
  'volume', 'time', 'hl2', 'hlc3', 'ohlc4', 'plot', 'plotshape',
  'plotchar', 'plotarrow', 'hline', 'fill', 'bgcolor', 'barcolor',
  'input', 'alert', 'log', 'runtime',
]

const PINE_OPERATORS = [
  '=', '>', '<', '!', '~', '?', ':', '==', '<=', '>=', '!=',
  '&&', '||', '++', '--', '+', '-', '*', '/', '&', '|', '^', '%',
  '<<', '>>', '>>>', '+=', '-=', '*=', '/=', '&=', '|=', '^=',
  '%=', '<<=', '>>=', '>>>=', ':=',
]

export const registerPineMonarchLanguage = (monaco: Monaco) => {
  const pineLanguage: Parameters<typeof monaco.languages.register>[0] = { id: 'pine' }
  monaco.languages.register(pineLanguage)

  monaco.languages.setMonarchTokensProvider('pine', {
    keywords: PINE_KEYWORDS,
    typeKeywords: PINE_TYPE_KEYWORDS,
    builtins: PINE_BUILTINS,
    operators: PINE_OPERATORS,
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
}
