import pineReference from './pineReference.json'

export type PineApiEntry = {
  name: string
  kind: 'function' | 'variable'
  description?: string
  signatures: string[]
  example?: string
}

export type PineSignature = {
  label: string
  parameters: string[]
  returnType?: string
}

export type LocalSymbol = {
  name: string
  kind: 'function' | 'variable'
  detail: string
  params?: string[]
}

type ApiCompletionSeed = {
  label: string
  kind: 'function' | 'variable'
  detail?: string
  documentation?: string
  insertText: string
  sortText: string
}

const PINE_API = pineReference as PineApiEntry[]

const ENTRY_BY_NAME = new Map<string, PineApiEntry>()
const SIGNATURES_BY_NAME = new Map<string, PineSignature[]>()
const DOCUMENTATION_BY_NAME = new Map<string, string | undefined>()
const GLOBAL_COMPLETION_SEEDS: ApiCompletionSeed[] = []
const COMPLETION_SEEDS_BY_NAMESPACE = new Map<string, ApiCompletionSeed[]>()

const SIGNATURE_REGEX = /^([^(]+)\(([^)]*)\)\s*(?:->)\s*(.*)$/

const toSignature = (line: string): PineSignature | null => {
  const match = line.match(SIGNATURE_REGEX)
  if (!match) return null
  const params = match[2]
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
  const returnType = match[3]?.trim() || undefined
  return {
    label: line,
    parameters: params,
    returnType,
  }
}

const buildSignatures = (entry: PineApiEntry): PineSignature[] => {
  if (!entry.signatures || entry.signatures.length === 0) {
    return []
  }
  return entry.signatures
    .map((line) => toSignature(line))
    .filter((value): value is PineSignature => Boolean(value))
}

const formatDocumentation = (entry: PineApiEntry): string | undefined => {
  const parts: string[] = []
  if (entry.description) {
    parts.push(entry.description)
  }
  if (entry.example) {
    parts.push(`Example:\n\n\`\`\`pine\n${entry.example}\n\`\`\``)
  }
  if (parts.length === 0) return undefined
  return parts.join('\n\n')
}

const getEntryNamespace = (name: string): string | null => {
  const dotIndex = name.indexOf('.')
  if (dotIndex <= 0) return null
  return name.slice(0, dotIndex)
}

PINE_API.forEach((entry) => {
  const signatures = buildSignatures(entry)
  const documentation = formatDocumentation(entry)
  const returnType = signatures[0]?.returnType
  const detail =
    entry.kind === 'function' && returnType ? `${entry.kind} -> ${returnType}` : entry.kind
  const namespace = getEntryNamespace(entry.name)

  if (!ENTRY_BY_NAME.has(entry.name)) {
    ENTRY_BY_NAME.set(entry.name, entry)
  }
  SIGNATURES_BY_NAME.set(entry.name, signatures)
  DOCUMENTATION_BY_NAME.set(entry.name, documentation)

  GLOBAL_COMPLETION_SEEDS.push({
    label: entry.name,
    kind: entry.kind,
    detail,
    documentation,
    insertText: entry.kind === 'function' ? `${entry.name}($1)` : entry.name,
    sortText: `1_${entry.name}`,
  })

  if (!namespace) {
    return
  }

  const namespacedSeed = {
    label: entry.name,
    kind: entry.kind,
    detail,
    documentation,
    insertText:
      entry.kind === 'function'
        ? `${entry.name.slice(namespace.length + 1)}($1)`
        : entry.name.slice(namespace.length + 1),
    sortText: `1_${entry.name}`,
  }
  const entries = COMPLETION_SEEDS_BY_NAMESPACE.get(namespace)
  if (entries) {
    entries.push(namespacedSeed)
  } else {
    COMPLETION_SEEDS_BY_NAMESPACE.set(namespace, [namespacedSeed])
  }
})

const LOCAL_VAR_REGEX =
  /^\s*(varip|var)?\s*(?:const\s*)?(?:(int|float|bool|string|color|line|label|box|table|array|matrix|map)\s+)?([A-Za-z_]\w*)\s*=\s*(.+)$/
const LOCAL_FUNC_REGEX = /^\s*([A-Za-z_]\w*)\s*\(([^)]*)\)\s*=>/
const INPUT_TYPE_REGEX = /\binput\.(int|float|bool|string|color|time|price|source)\b/

const resolveInputType = (value: string): string | null => {
  const match = value.match(INPUT_TYPE_REGEX)
  if (!match) return null
  const raw = match[1]
  switch (raw) {
    case 'int':
    case 'float':
    case 'bool':
    case 'string':
    case 'color':
      return raw
    case 'time':
      return 'int'
    case 'price':
    case 'source':
      return 'float'
    default:
      return null
  }
}

export const collectLocalSymbols = (code: string): LocalSymbol[] => {
  const locals = new Map<string, LocalSymbol>()
  const lines = code.split(/\r?\n/)

  lines.forEach((line) => {
    const funcMatch = line.match(LOCAL_FUNC_REGEX)
    if (funcMatch) {
      const [, name, paramsRaw] = funcMatch
      const params = paramsRaw
        .split(',')
        .map((value) => value.trim())
        .filter((value) => value.length > 0)
      locals.set(name, {
        name,
        kind: 'function',
        detail: 'local function',
        params,
      })
      return
    }

    const varMatch = line.match(LOCAL_VAR_REGEX)
    if (!varMatch) return

    const [, storage, explicitType, name, rhs] = varMatch
    const inputType = resolveInputType(rhs)
    const resolvedType = explicitType || inputType
    const seriesType = storage ? 'var' : 'series'
    const detail = resolvedType ? `${seriesType} ${resolvedType}` : seriesType
    locals.set(name, {
      name,
      kind: 'variable',
      detail,
    })
  })

  return Array.from(locals.values())
}

let cachedLocalSymbolsCode = ''
let cachedLocalSymbolsValue: LocalSymbol[] = []

const getCachedLocalSymbols = (code: string): LocalSymbol[] => {
  if (code === cachedLocalSymbolsCode) {
    return cachedLocalSymbolsValue
  }
  cachedLocalSymbolsCode = code
  cachedLocalSymbolsValue = collectLocalSymbols(code)
  return cachedLocalSymbolsValue
}

const getEntrySignatures = (name: string): PineSignature[] =>
  SIGNATURES_BY_NAME.get(name) ?? []

const findFunctionEntry = (name: string) => ENTRY_BY_NAME.get(name)

const getNamespacePrefix = (value: string): string | null => {
  const match = value.match(/([A-Za-z_]\w*)\.$/)
  return match ? match[1] : null
}

const isIdentifierChar = (value: string) => /[A-Za-z0-9_.]/.test(value)

const findCallContext = (
  text: string,
  offset: number
): { name: string; argIndex: number } | null => {
  let depth = 0
  let index = offset - 1
  while (index >= 0) {
    const ch = text[index]
    if (ch === ')') {
      depth += 1
    } else if (ch === '(') {
      if (depth === 0) break
      depth -= 1
    }
    index -= 1
  }
  if (index < 0) return null

  let nameEnd = index - 1
  while (nameEnd >= 0 && text[nameEnd] === ' ') nameEnd -= 1
  let nameStart = nameEnd
  while (nameStart >= 0 && isIdentifierChar(text[nameStart])) {
    nameStart -= 1
  }
  const name = text.slice(nameStart + 1, nameEnd + 1)
  if (!name) return null

  let argIndex = 0
  let argDepth = 0
  const argText = text.slice(index + 1, offset)
  for (let i = 0; i < argText.length; i += 1) {
    const ch = argText[i]
    if (ch === '(') argDepth += 1
    if (ch === ')') argDepth = Math.max(0, argDepth - 1)
    if (ch === ',' && argDepth === 0) argIndex += 1
  }

  return { name, argIndex }
}

export const registerPineLanguageFeatures = (monaco: {
  languages: {
    CompletionItemKind: Record<string, number>
    CompletionItemInsertTextRule: Record<string, number>
    registerCompletionItemProvider: (languageId: string, provider: unknown) => void
    registerSignatureHelpProvider: (languageId: string, provider: unknown) => void
  }
  Range: new (
    startLineNumber: number,
    startColumn: number,
    endLineNumber: number,
    endColumn: number
  ) => unknown
}) => {
  const registered = (registerPineLanguageFeatures as { registered?: boolean }).registered
  if (registered) return
  ;(registerPineLanguageFeatures as { registered?: boolean }).registered = true

  const toMonacoCompletion = (seed: ApiCompletionSeed) => ({
    label: seed.label,
    kind:
      seed.kind === 'function'
        ? monaco.languages.CompletionItemKind.Function
        : monaco.languages.CompletionItemKind.Variable,
    insertText: seed.insertText,
    insertTextRules:
      seed.kind === 'function'
        ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
        : undefined,
    detail: seed.detail,
    documentation: seed.documentation ? { value: seed.documentation } : undefined,
    sortText: seed.sortText,
  })

  const apiCompletions = GLOBAL_COMPLETION_SEEDS.map(toMonacoCompletion)
  const apiCompletionsByNamespace = new Map(
    Array.from(COMPLETION_SEEDS_BY_NAMESPACE.entries()).map(([namespace, entries]) => [
      namespace,
      entries.map(toMonacoCompletion),
    ])
  )

  monaco.languages.registerCompletionItemProvider('pine', {
    triggerCharacters: ['.', '_'],
    provideCompletionItems: (
      model: {
        getValue: () => string
        getLineContent: (line: number) => string
        getWordUntilPosition: (pos: {
          lineNumber: number
          column: number
        }) => { startColumn: number; endColumn: number }
      },
      position: { lineNumber: number; column: number }
    ) => {
      const code = model.getValue()
      const locals = getCachedLocalSymbols(code)
      const linePrefix = model
        .getLineContent(position.lineNumber)
        .slice(0, position.column - 1)
      const namespace = getNamespacePrefix(linePrefix)
      const word = model.getWordUntilPosition(position)
      const range = new monaco.Range(
        position.lineNumber,
        word.startColumn,
        position.lineNumber,
        word.endColumn
      )

      const suggestions = [] as Array<{
        label: string
        kind: number
        insertText: string
        insertTextRules?: number
        detail?: string
        documentation?: { value: string }
        sortText?: string
        range: unknown
      }>

      locals.forEach((symbol) => {
        if (namespace) return
        suggestions.push({
          label: symbol.name,
          kind:
            symbol.kind === 'function'
              ? monaco.languages.CompletionItemKind.Function
              : monaco.languages.CompletionItemKind.Variable,
          insertText: symbol.kind === 'function' ? `${symbol.name}($1)` : symbol.name,
          insertTextRules:
            symbol.kind === 'function'
              ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet
              : undefined,
          detail: symbol.detail,
          sortText: `0_${symbol.name}`,
          range,
        })
      })

      const builtinSuggestions = namespace
        ? apiCompletionsByNamespace.get(namespace) ?? []
        : apiCompletions
      builtinSuggestions.forEach((item) => {
        suggestions.push({
          ...item,
          range,
        })
      })

      return { suggestions }
    },
  })

  monaco.languages.registerSignatureHelpProvider('pine', {
    signatureHelpTriggerCharacters: ['(', ','],
    signatureHelpRetriggerCharacters: [','],
    provideSignatureHelp: (
      model: {
        getValue: () => string
        getOffsetAt: (pos: { lineNumber: number; column: number }) => number
      },
      position: { lineNumber: number; column: number }
    ) => {
      const text = model.getValue()
      const offset = model.getOffsetAt(position)
      const context = findCallContext(text, offset)
      if (!context) {
        return {
          value: { signatures: [], activeSignature: 0, activeParameter: 0 },
          dispose: () => {},
        }
      }

      const localFunctions = getCachedLocalSymbols(text).filter(
        (symbol) => symbol.kind === 'function'
      )
      const local = localFunctions.find((symbol) => symbol.name === context.name)
      const entry = findFunctionEntry(context.name)
      const signatures = entry ? getEntrySignatures(entry.name) : []
      const documentation = entry ? DOCUMENTATION_BY_NAME.get(entry.name) : undefined

      const signatureInfos = signatures.map((sig) => ({
        label: sig.label,
        documentation,
        parameters: sig.parameters.map((param) => ({ label: param })),
      }))

      if (signatureInfos.length === 0 && local) {
        const params = local.params ?? []
        signatureInfos.push({
          label: `${local.name}(${params.join(', ')})`,
          documentation: undefined,
          parameters: params.map((param) => ({ label: param })),
        })
      }

      const activeSignatureIndex = signatures.findIndex(
        (sig) => sig.parameters.length > context.argIndex
      )

      return {
        value: {
          signatures: signatureInfos,
          activeSignature: activeSignatureIndex < 0 ? 0 : activeSignatureIndex,
          activeParameter: context.argIndex,
        },
        dispose: () => {},
      }
    },
  })
}
