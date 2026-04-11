import type { Dispatch, SetStateAction } from 'react'
import type { InputSchemaItem, OptimizerGridPreset } from '../../lib/api'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'

type GridOptimizerPresetToolbarProps = {
  handleDeletePreset: () => Promise<void>
  handleSavePreset: (mode: 'update' | 'create') => Promise<void>
  handleSelectPreset: (presetId: string | null) => void
  handleStartNewGrid: () => void
  inputSchema: InputSchemaItem[]
  isDeletingPreset: boolean
  isLoadingInputs: boolean
  isLoadingPresets: boolean
  isSavingPreset: boolean
  presetError: string | null
  presetName: string
  presets: OptimizerGridPreset[]
  selectedPresetId: string | null
  setPresetName: Dispatch<SetStateAction<string>>
}

export default function GridOptimizerPresetToolbar({
  handleDeletePreset,
  handleSavePreset,
  handleSelectPreset,
  handleStartNewGrid,
  inputSchema,
  isDeletingPreset,
  isLoadingInputs,
  isLoadingPresets,
  isSavingPreset,
  presetError,
  presetName,
  presets,
  selectedPresetId,
  setPresetName,
}: GridOptimizerPresetToolbarProps) {
  const controlsDisabled = isLoadingInputs || inputSchema.length === 0

  return (
    <div className="space-y-3 border-t border-border/70 px-4 py-3">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] xl:items-end">
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Saved grid
          </label>
          <Select
            value={selectedPresetId ?? ''}
            onChange={(event) => handleSelectPreset(event.target.value || null)}
            disabled={isLoadingInputs || isLoadingPresets || inputSchema.length === 0}
            className="h-10"
            aria-label="Saved parameter grid"
          >
            <option value="">Current grid</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Preset name
          </label>
          <Input
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Grid name"
            disabled={controlsDisabled}
            className="h-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <Button variant="outline" size="sm" onClick={handleStartNewGrid} disabled={controlsDisabled}>
            New
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSavePreset(selectedPresetId ? 'update' : 'create')}
            disabled={controlsDisabled || isSavingPreset}
          >
            {isSavingPreset ? 'Saving...' : selectedPresetId ? 'Save' : 'Save as new'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSavePreset('create')}
            disabled={controlsDisabled || isSavingPreset}
          >
            Save copy
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => void handleDeletePreset()}
            disabled={!selectedPresetId || isDeletingPreset}
          >
            {isDeletingPreset ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </div>

      {presetError ? (
        <div className="rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
          {presetError}
        </div>
      ) : null}
    </div>
  )
}
