import type { InputSchemaItem } from '../../lib/api'

const getNumericPrecision = (value: number) => {
  const text = value.toString()
  if (text.includes('e-')) {
    const [, exponent] = text.split('e-')
    return Number(exponent) || 0
  }
  const [, decimals] = text.split('.')
  return decimals ? decimals.length : 0
}

export const normalizeOptimizerResultInputs = (
  inputs: Record<string, unknown>,
  inputSchema: InputSchemaItem[],
) => {
  const schemaById = new Map(inputSchema.map((input) => [input.id, input]))

  return Object.fromEntries(
    Object.entries(inputs).map(([key, value]) => {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return [key, value]
      }

      const schema = schemaById.get(key)
      if (schema?.param_type === 'int') {
        return [key, Math.round(value)]
      }

      const stepPrecision =
        typeof schema?.step === 'number' && Number.isFinite(schema.step)
          ? getNumericPrecision(schema.step)
          : 0
      const defaultPrecision =
        typeof schema?.default_value === 'number' && Number.isFinite(schema.default_value)
          ? getNumericPrecision(schema.default_value)
          : 0
      const precision = Math.min(6, Math.max(stepPrecision, defaultPrecision, 0))

      return [key, Number(value.toFixed(precision || 6))]
    }),
  )
}
