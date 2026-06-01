import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import type { InputSchemaItem } from '../../lib/api'
import { api } from '../../lib/api'
import { applyInferredInputTitles } from '../../lib/pineInputs'
import { loadScript } from '../../lib/scriptCatalog'
import type { NumericParamOverride, OptimizerSelectOption, ParamOverride } from './types'
import {
  buildDefaultParamOverrides,
  buildOptimizerOverrides,
} from './utils'

type ScriptSelection = {
  id: string
  name: string
}

type UseGridOptimizerInputOverridesOptions = {
  selectedScript: ScriptSelection | null
  setError: (error: string | null) => void
}

export default function useGridOptimizerInputOverrides({
  selectedScript,
  setError,
}: UseGridOptimizerInputOverridesOptions) {
  const { t } = useI18n()
  const [paramOverrides, setParamOverrides] = useState<Record<string, ParamOverride>>({})
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)

  const preparedOptimizerOverrides = useMemo(
    () => buildOptimizerOverrides(inputSchema, paramOverrides),
    [inputSchema, paramOverrides]
  )

  const loadInputs = useCallback(async () => {
    if (!selectedScript) {
      setInputSchema([])
      setParamOverrides({})
      setError(t('scan.inputOverrides.error.selectScript'))
      return
    }
    setIsLoadingInputs(true)
    setError(null)
    setInputSchema([])
    setParamOverrides({})
    try {
      const script = await loadScript(selectedScript.id)
      const response = await api.extractInputs(script.code)
      const labeledInputs = applyInferredInputTitles(response.inputs, script.code)
      setInputSchema(labeledInputs)
      setParamOverrides(buildDefaultParamOverrides(labeledInputs))
      if (!response.is_strategy) {
        setError(t('scan.inputOverrides.error.notStrategy'))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('scan.inputOverrides.error.extractFailed'))
    } finally {
      setIsLoadingInputs(false)
    }
  }, [selectedScript, setError, t])

  useEffect(() => { loadInputs() }, [loadInputs])

  const updateNumericOverride = useCallback((id: string, field: keyof NumericParamOverride, value: number) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'numeric') return prev
      return { ...prev, [id]: { ...override, [field]: value } }
    })
  }, [])

  const setParamEnabled = useCallback((id: string, enabled: boolean) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override) return prev
      return { ...prev, [id]: { ...override, enabled } }
    })
  }, [])

  const toggleSelectOption = useCallback((id: string, option: OptimizerSelectOption, exclusive = false) => {
    setParamOverrides((prev) => {
      const override = prev[id]
      if (!override || override.kind !== 'select') return prev
      if (exclusive) {
        return { ...prev, [id]: { ...override, options: [option] } }
      }
      const selected = new Set<OptimizerSelectOption>(override.options)
      if (selected.has(option)) selected.delete(option)
      else selected.add(option)
      let nextOptions = Array.from(selected)
      if (nextOptions.length === 0) {
        const [fallback] = override.options
        nextOptions = fallback !== undefined ? [fallback] : []
      }
      return { ...prev, [id]: { ...override, options: nextOptions } }
    })
  }, [])

  const replaceParamOverrides = useCallback((next: Record<string, ParamOverride>) => {
    setParamOverrides(next)
  }, [])

  const resetParamOverrides = useCallback(() => {
    setParamOverrides(buildDefaultParamOverrides(inputSchema))
  }, [inputSchema])

  return {
    inputSchema,
    isLoadingInputs,
    paramOverrides,
    preparedOptimizerOverrides,
    replaceParamOverrides,
    resetParamOverrides,
    setParamEnabled,
    toggleSelectOption,
    updateNumericOverride,
  }
}
