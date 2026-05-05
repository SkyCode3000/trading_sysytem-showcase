import { useCallback } from 'react'
import { NumericInput } from '../../components/settings/SettingsControls'
import type { SpinEditRenderer } from './gridOptimizerBuilderSetupShared'

export default function useGridOptimizerSpinEditRenderer(): SpinEditRenderer {
  return useCallback(
    (value, onChange, options) => (
      <NumericInput
        value={value}
        onChange={onChange}
        min={options?.min}
        max={options?.max}
        step={options?.step ?? 1}
        fallbackValue={options?.fallbackValue ?? value}
        size="md"
        showStepper
        stepperVisibility="always"
        className={options?.className ?? 'w-full'}
        align={options?.align ?? 'left'}
      />
    ),
    [],
  )
}
