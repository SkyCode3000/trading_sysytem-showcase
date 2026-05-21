import type { ScriptMetadata } from '../../lib/api'

export const shouldBuildOverlayPlotsBehindCandles = (
  scriptMetadata: ScriptMetadata | null,
  pineVersion?: string | null
): boolean => {
  if (!(scriptMetadata?.overlay ?? true)) return false
  if (scriptMetadata?.behind_chart !== null && scriptMetadata?.behind_chart !== undefined) {
    return scriptMetadata.behind_chart
  }
  return pineVersion !== 'V1'
}
