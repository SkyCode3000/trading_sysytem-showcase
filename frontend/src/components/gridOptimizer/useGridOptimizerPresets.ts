import { useCallback, useEffect, useMemo, useState } from 'react'
import type { InputSchemaItem, OptimizerGridPreset } from '../../lib/api'
import { api } from '../../lib/api'
import { applyOptimizerGridPreset, buildNextPresetName, serializeParamOverrides } from './presets'
import type { ParamOverride } from './types'

type StrategyOption = {
  id: string
  name: string
  code: string
}

export default function useGridOptimizerPresets({
  selectedStrategy,
  inputSchema,
  paramOverrides,
  replaceParamOverrides,
  resetParamOverrides,
}: {
  selectedStrategy: StrategyOption | null
  inputSchema: InputSchemaItem[]
  paramOverrides: Record<string, ParamOverride>
  replaceParamOverrides: (next: Record<string, ParamOverride>) => void
  resetParamOverrides: () => void
}) {
  const [presets, setPresets] = useState<OptimizerGridPreset[]>([])
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null)
  const [presetName, setPresetName] = useState('')
  const [isLoadingPresets, setIsLoadingPresets] = useState(false)
  const [isSavingPreset, setIsSavingPreset] = useState(false)
  const [isDeletingPreset, setIsDeletingPreset] = useState(false)
  const [presetError, setPresetError] = useState<string | null>(null)

  const nextPresetName = useMemo(() => buildNextPresetName(presets), [presets])
  const selectedPreset = useMemo(
    () => presets.find((preset) => preset.id === selectedPresetId) ?? null,
    [presets, selectedPresetId]
  )

  const loadPresets = useCallback(async () => {
    if (!selectedStrategy) {
      setPresets([])
      setSelectedPresetId(null)
      setPresetName('')
      setPresetError(null)
      return
    }
    setIsLoadingPresets(true)
    setPresetError(null)
    try {
      const response = await api.optimizerListPresets(selectedStrategy.id)
      setPresets(response.presets)
      setSelectedPresetId(null)
      setPresetName(buildNextPresetName(response.presets))
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : 'Failed to load optimizer grids')
      setPresets([])
      setSelectedPresetId(null)
      setPresetName('')
    } finally {
      setIsLoadingPresets(false)
    }
  }, [selectedStrategy])

  useEffect(() => {
    void loadPresets()
  }, [loadPresets])

  const handleSelectPreset = useCallback(
    (presetId: string | null) => {
      if (!presetId) {
        setSelectedPresetId(null)
        setPresetName(nextPresetName)
        return
      }
      const preset = presets.find((item) => item.id === presetId)
      if (!preset) return
      setSelectedPresetId(preset.id)
      setPresetName(preset.name)
      replaceParamOverrides(applyOptimizerGridPreset(inputSchema, preset))
    },
    [inputSchema, nextPresetName, presets, replaceParamOverrides]
  )

  const handleSavePreset = useCallback(
    async (mode: 'update' | 'create') => {
      if (!selectedStrategy) {
        setPresetError('Select a strategy before saving a grid')
        return
      }
      if (inputSchema.length === 0) {
        setPresetError('Load strategy inputs before saving a grid')
        return
      }
      const nextName = presetName.trim() || nextPresetName
      setIsSavingPreset(true)
      setPresetError(null)
      try {
        const payload = {
          name: nextName,
          param_overrides: serializeParamOverrides(paramOverrides),
        }
        const saved =
          mode === 'update' && selectedPresetId
            ? await api.optimizerUpdatePreset(selectedPresetId, payload)
            : await api.optimizerCreatePreset({
                strategy_id: selectedStrategy.id,
                ...payload,
              })

        setPresets((prev) => {
          const filtered = prev.filter((preset) => preset.id !== saved.id)
          return [saved, ...filtered].sort((lhs, rhs) => rhs.updated_at - lhs.updated_at)
        })
        setSelectedPresetId(saved.id)
        setPresetName(saved.name)
      } catch (err) {
        setPresetError(err instanceof Error ? err.message : 'Failed to save optimizer grid')
      } finally {
        setIsSavingPreset(false)
      }
    },
    [inputSchema.length, nextPresetName, paramOverrides, presetName, selectedPresetId, selectedStrategy]
  )

  const handleDeletePreset = useCallback(async () => {
    if (!selectedPreset) return
    setIsDeletingPreset(true)
    setPresetError(null)
    try {
      await api.optimizerDeletePreset(selectedPreset.id)
      setPresets((prev) => prev.filter((preset) => preset.id !== selectedPreset.id))
      setSelectedPresetId(null)
      setPresetName(buildNextPresetName(presets.filter((preset) => preset.id !== selectedPreset.id)))
      resetParamOverrides()
    } catch (err) {
      setPresetError(err instanceof Error ? err.message : 'Failed to delete optimizer grid')
    } finally {
      setIsDeletingPreset(false)
    }
  }, [presets, resetParamOverrides, selectedPreset])

  const handleStartNewGrid = useCallback(() => {
    setSelectedPresetId(null)
    setPresetName(nextPresetName)
    setPresetError(null)
    resetParamOverrides()
  }, [nextPresetName, resetParamOverrides])

  const clearPresetSelection = useCallback(() => {
    setSelectedPresetId(null)
    setPresetName(nextPresetName)
    setPresetError(null)
  }, [nextPresetName])

  return {
    presets,
    selectedPreset,
    selectedPresetId,
    presetName,
    setPresetName,
    isLoadingPresets,
    isSavingPreset,
    isDeletingPreset,
    presetError,
    setPresetError,
    clearPresetSelection,
    handleSelectPreset,
    handleStartNewGrid,
    handleSavePreset,
    handleDeletePreset,
    loadPresets,
  }
}
