import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import {
  humanizeInputId,
  inferInputTitlesFromCode,
  isGenericInputLabel,
  resolveInputLabel,
} from '../../lib/pineInputs'
import type { OptimizerParamColumn } from './resultsTreeTypes'

export const humanizeOptimizerParamId = humanizeInputId
export const inferOptimizerInputTitlesFromCode = inferInputTitlesFromCode

export const buildOptimizerParamColumns = (
  inputSchema: InputSchemaItem[],
  request?: GridOptimizeRequest | null,
  results: GridResult[] = [],
  scriptCode?: string | null,
) => {
  const inferredTitles = inferOptimizerInputTitlesFromCode(scriptCode)
  const requestedIds = Object.keys(request?.param_overrides ?? {})
  const fallbackIds =
    requestedIds.length > 0
      ? requestedIds
      : Array.from(new Set(results.flatMap((result) => Object.keys(result.inputs ?? {}))))

  if (fallbackIds.length === 0) return []

  const fallbackSet = new Set(fallbackIds)
  const columns: OptimizerParamColumn[] = []
  const seen = new Set<string>()

  for (const input of inputSchema) {
    if (!fallbackSet.has(input.id) || seen.has(input.id)) continue
    seen.add(input.id)
    columns.push({
      id: input.id,
      label: resolveInputLabel(input, inferredTitles.get(input.id)),
    })
  }

  for (const id of fallbackIds) {
    if (seen.has(id)) continue
    seen.add(id)
    const inferredTitle = inferredTitles.get(id)
    columns.push({
      id,
      label:
        inferredTitle && !isGenericInputLabel(inferredTitle)
          ? inferredTitle
          : humanizeOptimizerParamId(id),
    })
  }

  return columns
}

export const buildOptimizerInputLabelMap = (inputSchema: InputSchemaItem[]) =>
  new Map(inputSchema.map((input) => [input.id, resolveInputLabel(input)]))

export const formatOptimizerParamValue = (value: unknown) => {
  if (value === null || value === undefined) return '--'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '--'
    if (Number.isInteger(value)) return String(value)
    return value.toFixed(6).replace(/\.?0+$/, '')
  }
  return String(value)
}

export const orderOptimizerInputEntries = (
  inputSchema: InputSchemaItem[],
  values: Record<string, unknown>,
) => {
  const ordered: Array<[string, unknown]> = []
  const seen = new Set<string>()

  for (const input of inputSchema) {
    if (!Object.prototype.hasOwnProperty.call(values, input.id)) continue
    seen.add(input.id)
    ordered.push([input.id, values[input.id]])
  }

  for (const entry of Object.entries(values)) {
    if (seen.has(entry[0])) continue
    ordered.push(entry)
  }

  return ordered
}
