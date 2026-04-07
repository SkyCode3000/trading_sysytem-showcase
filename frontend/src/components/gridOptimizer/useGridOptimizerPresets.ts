import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  InputSchemaItem,
  OptimizerGridPreset,
  OptimizerRelativeRangeUnit,
} from '../../lib/api'
import { api } from '../../lib/api'
import {
  applyOptimizerGridPreset,
  applyOptimizerGridPresetScope,
  buildNextPresetName,
  buildOptimizerPresetScopePayload,
  scopeToSelectionDraft,
  serializeParamOverrides,
} from './presets'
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
  selectedSymbols,
  setSelectedSymbols,
  selectedTimeframes,
  setSelectedTimeframes,
  rangeFrom,
  setRangeFrom,
  rangeTo,
  setRangeTo,
  optimizerMode,
  setOptimizerMode,
  scheduleLookbackAmount,
  setScheduleLookbackAmount,
  scheduleLookbackUnit,
  setScheduleLookbackUnit,
  execMode,
  setExecMode,
  topK,
  setTopK,
  sortBy,
  setSortBy,
}: {
  selectedStrategy: StrategyOption | null
  inputSchema: InputSchemaItem[]
  paramOverrides: Record<string, ParamOverride>
  replaceParamOverrides: (next: Record<string, ParamOverride>) => void
  resetParamOverrides: () => void
  selectedSymbols: string[]
  setSelectedSymbols: (symbols: string[]) => void
  selectedTimeframes: string[]
  setSelectedTimeframes: (timeframes: string[]) => void
  rangeFrom: string
  setRangeFrom: (value: string) => void
  rangeTo: string
  setRangeTo: (value: string) => void
  optimizerMode: 'manual' | 'schedule'
  setOptimizerMode: (value: 'manual' | 'schedule') => void
  scheduleLookbackAmount: number
  setScheduleLookbackAmount: (value: number) => void
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
  setScheduleLookbackUnit: (value: OptimizerRelativeRangeUnit) => void
  execMode: string
  setExecMode: (value: string) => void
  topK: number
  setTopK: (value: number) => void
  sortBy: string
  setSortBy: (value: string) => void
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
      applyOptimizerGridPresetScope(preset, (scope) => {
        const next = scopeToSelectionDraft(scope)
        setSelectedSymbols(next.symbols)
        setSelectedTimeframes(next.timeframes)
        setRangeFrom(next.rangeFrom)
        setRangeTo(next.rangeTo)
        if (next.lookback) {
          setOptimizerMode('schedule')
          setScheduleLookbackAmount(Math.max(1, Math.trunc(next.lookback.amount)))
          setScheduleLookbackUnit(next.lookback.unit)
        } else {
          setOptimizerMode('manual')
        }
        setExecMode(next.execMode)
        setTopK(next.topK)
        setSortBy(next.sortBy)
      })
    },
    [
      inputSchema,
      nextPresetName,
      presets,
      replaceParamOverrides,
      setExecMode,
      setRangeFrom,
      setRangeTo,
      setOptimizerMode,
      setScheduleLookbackAmount,
      setScheduleLookbackUnit,
      setSelectedSymbols,
      setSelectedTimeframes,
      setSortBy,
      setTopK,
    ]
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
          scope: buildOptimizerPresetScopePayload({
            symbols: selectedSymbols,
            timeframes: selectedTimeframes,
            rangeFrom,
            rangeTo,
            lookback:
              optimizerMode === 'schedule'
                ? {
                    amount: Math.max(1, Math.trunc(scheduleLookbackAmount)),
                    unit: scheduleLookbackUnit,
                  }
                : null,
            executionMode: execMode,
            sortBy,
            topK,
          }),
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
    [
      execMode,
      inputSchema.length,
      nextPresetName,
      optimizerMode,
      paramOverrides,
      presetName,
      rangeFrom,
      rangeTo,
      scheduleLookbackAmount,
      scheduleLookbackUnit,
      selectedPresetId,
      selectedStrategy,
      selectedSymbols,
      selectedTimeframes,
      sortBy,
      topK,
    ]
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
