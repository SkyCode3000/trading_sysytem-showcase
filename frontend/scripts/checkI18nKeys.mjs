import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const localeDir = resolve(rootDir, 'src/i18n/locales')

const keyPattern = /^\s*'([^']+)'\s*:/gm

const readKeysFromSource = (source) => [...source.matchAll(keyPattern)].map((match) => match[1])

const readLocaleKeys = (localeName) => {
  const namespaceDir = resolve(localeDir, localeName)
  const files = existsSync(namespaceDir)
    ? readdirSync(namespaceDir)
        .filter((fileName) => fileName.endsWith('.ts'))
        .sort()
        .map((fileName) => resolve(namespaceDir, fileName))
    : [resolve(localeDir, `${localeName}.ts`)]
  const keys = files.flatMap((filePath) => readKeysFromSource(readFileSync(filePath, 'utf8')))
  const seen = new Set()
  const duplicates = new Set()
  for (const key of keys) {
    if (seen.has(key)) duplicates.add(key)
    seen.add(key)
  }
  return { keys, keySet: seen, duplicates: [...duplicates].sort() }
}

const namespaceOf = (key) => key.split('.')[0] ?? key

const formatList = (items) => (items.length === 0 ? 'none' : items.map((item) => `  - ${item}`).join('\n'))

const en = readLocaleKeys('en')
const ru = readLocaleKeys('ru')

const missingInRu = en.keys.filter((key) => !ru.keySet.has(key))
const extraInRu = ru.keys.filter((key) => !en.keySet.has(key))
const namespaces = new Map()

for (const key of en.keys) {
  const namespace = namespaceOf(key)
  namespaces.set(namespace, (namespaces.get(namespace) ?? 0) + 1)
}

const namespaceReport = [...namespaces.entries()]
  .sort(([left], [right]) => left.localeCompare(right))
  .map(([namespace, count]) => `${namespace}:${count}`)
  .join(', ')

console.log(`i18n keys: en=${en.keys.length}, ru=${ru.keys.length}`)
console.log(`i18n namespaces: ${namespaceReport}`)

const failures = [
  ['duplicate keys in en.ts', en.duplicates],
  ['duplicate keys in ru.ts', ru.duplicates],
  ['missing keys in ru.ts', missingInRu],
  ['extra keys in ru.ts', extraInRu],
].filter(([, items]) => items.length > 0)

if (failures.length > 0) {
  for (const [label, items] of failures) {
    console.error(`\n${label}:`)
    console.error(formatList(items))
  }
  process.exitCode = 1
}
