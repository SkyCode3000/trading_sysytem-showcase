import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { InputSchemaItem } from '../../lib/api'
import { useI18n } from '../../i18n'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import type { OptimizerSelectOption, ParamOverride } from './types'
import type { SpinEditRenderer } from './gridOptimizerBuilderSetupShared'
import GridOptimizerParameterGridCard from './GridOptimizerParameterGridCard'

type GridOptimizerParameterGridPanelProps = {
  showParams: boolean
  setShowParams: Dispatch<SetStateAction<boolean>>
  isLoadingInputs: boolean
  presetToolbar: ReactNode
  inputSchema: InputSchemaItem[]
  paramOverrides: Record<string, ParamOverride>
  buildSelectOptions: (input: InputSchemaItem) => OptimizerSelectOption[]
  isBooleanInputType: (value: string) => boolean
  optionValueKey: (value: OptimizerSelectOption) => string
  optionLabel: (value: OptimizerSelectOption) => string
  setParamEnabled: (inputId: string, enabled: boolean) => void
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step' | 'fixedValue', value: number) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  renderSpinEdit: SpinEditRenderer
}

export default function GridOptimizerParameterGridPanel({
  showParams,
  setShowParams,
  isLoadingInputs,
  presetToolbar,
  inputSchema,
  paramOverrides,
  buildSelectOptions,
  isBooleanInputType,
  optionValueKey,
  optionLabel,
  setParamEnabled,
  updateNumericOverride,
  toggleSelectOption,
  renderSpinEdit,
}: GridOptimizerParameterGridPanelProps) {
  const { t } = useI18n()

  return (
    <Panel className="flex flex-col overflow-hidden rounded-[16px] border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="flex-row items-center justify-between gap-3 border-b border-border/60 bg-transparent px-4 py-2.5">
        <PanelTitle>{t('scan.parameter.title')}</PanelTitle>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setShowParams((prev) => !prev)}
            className="inline-flex min-h-[32px] items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
          >
            {isLoadingInputs ? (
              <Loader2 size={16} className="animate-spin" />
            ) : showParams ? (
              <ChevronUp size={16} />
            ) : (
              <ChevronDown size={16} />
            )}
            {showParams ? t('common.hide') : t('common.show')}
          </button>
        </div>
      </PanelHeader>
      {presetToolbar}
      {showParams ? (
        <PanelContent className="max-h-[min(56vh,680px)] overflow-y-auto px-4 py-2.5">
          <div className="grid content-start gap-3 lg:grid-cols-2">
            {inputSchema.map((input) => (
              <GridOptimizerParameterGridCard
                key={input.id}
                buildSelectOptions={buildSelectOptions}
                input={input}
                isBooleanInputType={isBooleanInputType}
                optionLabel={optionLabel}
                optionValueKey={optionValueKey}
                override={paramOverrides[input.id]}
                renderSpinEdit={renderSpinEdit}
                setParamEnabled={setParamEnabled}
                toggleSelectOption={toggleSelectOption}
                updateNumericOverride={updateNumericOverride}
              />
            ))}
          </div>
        </PanelContent>
      ) : null}
    </Panel>
  )
}
