import type { Monaco } from '@monaco-editor/react'

export const PINE_KEYWORDS = [
  'if', 'else', 'for', 'while', 'to', 'by', 'in', 'and', 'or', 'not',
  'import', 'export', 'switch', 'type', 'method', 'enum',
]

export const PINE_DECLARATIONS = [
  'strategy', 'indicator', 'library',
]

export const PINE_STORAGE_KEYWORDS = [
  'var', 'varip',
]

export const PINE_CONSTANTS = [
  'true', 'false', 'na',
]

export const PINE_TYPE_KEYWORDS = [
  'int', 'float', 'bool', 'string', 'color', 'line', 'label', 'box',
  'table', 'array', 'matrix', 'map', 'series', 'simple', 'const',
]

export const PINE_BUILTINS = [
  'ta', 'math', 'str', 'array', 'matrix', 'map', 'request', 'ticker',
  'syminfo', 'timeframe', 'plot', 'plotshape', 'plotchar', 'plotarrow',
  'hline', 'fill', 'bgcolor', 'barcolor', 'input', 'alert', 'log',
  'runtime', 'strategy',
]

export const PINE_SERIES = [
  'bar_index', 'close', 'open', 'high', 'low', 'volume', 'time',
  'hl2', 'hlc3', 'ohlc4',
]

const PINE_OPERATORS = [
  '=', '>', '<', '!', '~', '?', ':', '==', '<=', '>=', '!=',
  '&&', '||', '++', '--', '+', '-', '*', '/', '&', '|', '^', '%',
  '<<', '>>', '>>>', '+=', '-=', '*=', '/=', '&=', '|=', '^=',
  '%=', '<<=', '>>=', '>>>=', ':=',
]

export const registerPineMonarchLanguage = (monaco: Monaco) => {
  monaco.languages.register({ id: 'pine' })

  monaco.languages.setMonarchTokensProvider('pine', {
    keywords: PINE_KEYWORDS,
    declarations: PINE_DECLARATIONS,
    storageKeywords: PINE_STORAGE_KEYWORDS,
    constants: PINE_CONSTANTS,
    typeKeywords: PINE_TYPE_KEYWORDS,
    builtins: PINE_BUILTINS,
    series: PINE_SERIES,
    operators: PINE_OPERATORS,
    symbols: /[=><!~?:&|+*/^%-]+/,
    tokenizer: {
      root: [
        [/\/\/@.*$/, 'annotation'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/"([^"\\]|\\.)*$/, 'string.invalid'],
        [/"/, 'string', '@string'],
        [/'([^'\\]|\\.)*$/, 'string.invalid'],
        [/'/, 'string', '@stringSingle'],
        [/\d*\.\d+([eE][+-]?\d+)?/, 'number.float'],
        [/\d+/, 'number'],
        [/[a-zA-Z_]\w*(?=\s*\()/, {
          cases: {
            '@declarations': 'keyword.declaration',
            '@builtins': 'variable.predefined',
            '@default': 'function',
          },
        }],
        [/[a-zA-Z_]\w*/, {
          cases: {
            '@keywords': 'keyword',
            '@declarations': 'keyword.declaration',
            '@storageKeywords': 'keyword.storage',
            '@constants': 'constant.language',
            '@typeKeywords': 'type',
            '@builtins': 'variable.predefined',
            '@series': 'variable.language',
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
