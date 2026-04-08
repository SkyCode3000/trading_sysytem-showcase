const PINE_VERSION_RE = /^\s*\/\/\s*@version\s*=\s*([1-6])\b/m

export const detectPineVersion = (code: string): string => {
  const match = code.match(PINE_VERSION_RE)
  return match ? `v${match[1]}` : 'v1'
}
