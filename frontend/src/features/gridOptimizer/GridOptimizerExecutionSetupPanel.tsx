import { ChevronRight } from 'lucide-react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import type { OptimizerAdaptiveQualityPolicy, OptimizerExecutionMode } from '../../lib/api'
import { cn } from '../../lib/cn'
import ScriptSearchModal from '../../components/ScriptSearchModal'
import Select from '../../components/ui/Select'
import type { GpuModeStatus } from './types'
import {
  builderFieldLabelClass,
  builderSectionClass,
  type SpinEditRenderer,
  type ScriptOption,
} from './gridOptimizerBuilderSetupShared'

type GridOptimizerExecutionSetupPanelProps = {
  scripts: ScriptOption[]
  selectedScriptId: string | null
  selectedScript: ScriptOption | null
  setSelectedScriptId: (scriptId: string, script?: ScriptOption) => void
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  setAdaptiveQuality: Dispatch<SetStateAction<OptimizerAdaptiveQualityPolicy>>
  gpuModeStatus: GpuModeStatus
  topK: number
  setTopK: Dispatch<SetStateAction<number>>
  sortBy: string
  setSortBy: Dispatch<SetStateAction<string>>
  sortOptions: Array<{ value: string; label: string }>
  renderSpinEdit: SpinEditRenderer
}

export default function GridOptimizerExecutionSetupPanel({
  scripts,
  selectedScriptId,
  selectedScript,
  setSelectedScriptId,
  execModes,
  execMode,
  setExecMode,
  adaptiveQuality,
  setAdaptiveQuality,
  gpuModeStatus,
  topK,
  setTopK,
  sortBy,
  setSortBy,
  sortOptions,
  renderSpinEdit,
}: GridOptimizerExecutionSetupPanelProps) {
  const [showScriptModal, setshowScriptModal] = useState(false)

  return (
    <>
      <section className={cn(builderSectionClass, 'space-y-3')}>
        <div className="space-y-2">
          <label className={builderFieldLabelClass}>Script</label>
          <button
            type="button"
            onClick={() => setshowScriptModal(true)}
            className="flex h-11 w-full items-center justify-between gap-4 rounded-[14px] border border-border/75 bg-[hsl(var(--surface-soft)/0.14)] px-4 text-left transition hover:border-primary/22 hover:bg-[hsl(var(--surface-soft)/0.22)]"
          >
            <div className="min-w-0 truncate text-sm font-semibold text-foreground">
              {selectedScript?.name ?? 'Select script'}
            </div>
            <ChevronRight size={14} className="shrink-0 text-muted-foreground" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_112px_164px] sm:items-end">
          <div className="space-y-2">
            <label className={builderFieldLabelClass}>Execution mode</label>
            <Select
              value={execMode}
              onChange={(event) => setExecMode(event.target.value as OptimizerExecutionMode)}
              className="h-10"
              aria-label="Execution mode"
            >
              {execModes.map((mode) => (
                <option key={mode.value} value={mode.value} disabled={mode.disabled}>
                  {mode.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <label className={builderFieldLabelClass}>Top K</label>
            {renderSpinEdit(topK, (next) => setTopK(Math.max(1, Math.trunc(next))), {
              min: 1,
              step: 1,
              fallbackValue: 20,
              className: 'h-10 w-full',
              align: 'right',
            })}
          </div>

          <div className="space-y-2">
            <label className={builderFieldLabelClass}>Sort by</label>
            <Select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              className="h-10"
              aria-label="Sort by"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {execMode === 'cpu_adaptive' ? (
          <div className="grid gap-3 sm:grid-cols-[164px] sm:items-end">
            <div className="space-y-2">
              <label className={builderFieldLabelClass}>Quality check</label>
              <Select
                value={adaptiveQuality}
                onChange={(event) =>
                  setAdaptiveQuality(event.target.value as OptimizerAdaptiveQualityPolicy)
                }
                className="h-10"
              >
                <option value="off">Off</option>
                <option value="auto">Auto</option>
                <option value="verified">Verified</option>
              </Select>
            </div>
          </div>
        ) : null}

        {gpuModeStatus.disabled ? (
          <div className="rounded-[12px] border border-border/55 bg-[hsl(var(--surface-soft)/0.08)] px-3 py-2 text-xs text-muted-foreground">
            <span className="font-semibold uppercase tracking-[0.12em] text-foreground/78">GPU status</span>
            <span className="ml-2">{gpuModeStatus.summary}</span>
          </div>
        ) : null}
      </section>

      <ScriptSearchModal
        open={showScriptModal}
        scripts={scripts}
        activeScriptId={selectedScriptId}
        onSelect={(nextScriptId, script) =>
          setSelectedScriptId(
            nextScriptId,
            script ? { id: script.id, name: script.name } : undefined,
          )
        }
        onClose={() => setshowScriptModal(false)}
      />
    </>
  )
}
