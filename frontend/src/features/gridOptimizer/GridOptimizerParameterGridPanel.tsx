import { ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import type { InputSchemaItem } from '../../lib/api'
import { cn } from '../../lib/cn'
import { resolveInputParamType } from '../../lib/pineInputs'
import Checkbox from '../../components/ui/Checkbox'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import type { OptimizerSelectOption, ParamOverride } from './types'

type SpinEditOptions = {
  min?: number
  max?: number
  step?: number
  fallbackValue?: number
  className?: string
  align?: 'left' | 'center' | 'right'
}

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
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step', value: number) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  renderSpinEdit: (
    value: number,
    onChange: (next: number) => void,
    options?: SpinEditOptions
  ) => ReactNode
}

function ChoiceChip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-w-[64px] items-center justify-center rounded-[10px] border px-3 py-1.5 text-xs font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
          : 'border-border/80 bg-[hsl(var(--surface-soft)/0.26)] text-foreground/86 hover:border-primary/20 hover:text-foreground'
      )}
    >
      {children}
    </button>
  )
}

function ParamField({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      {children}
    </div>
  )
}

function BooleanChoiceGroup({
  selectedValues,
  onToggle,
  trueLabel,
  falseLabel,
}: {
  selectedValues: OptimizerSelectOption[]
  onToggle: (option: boolean) => void
  trueLabel: string
  falseLabel: string
}) {
  const hasTrue = selectedValues.some((value) => value === true)
  const hasFalse = selectedValues.some((value) => value === false)

  return (
    <div className="inline-flex items-center rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.3)] p-1">
      <ChoiceChip active={hasTrue} onClick={() => onToggle(true)}>
        {trueLabel}
      </ChoiceChip>
      <ChoiceChip active={hasFalse} onClick={() => onToggle(false)}>
        {falseLabel}
      </ChoiceChip>
    </div>
  )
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
  return (
    <Panel className="flex flex-col overflow-hidden rounded-[16px] border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="flex-row items-center justify-between gap-3 border-b border-border/60 bg-transparent px-4 py-2.5">
        <PanelTitle>Parameter grid</PanelTitle>
        <button
          type="button"
          onClick={() => setShowParams((prev) => !prev)}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          {isLoadingInputs ? (
            <Loader2 size={16} className="animate-spin" />
          ) : showParams ? (
            <ChevronUp size={16} />
          ) : (
            <ChevronDown size={16} />
          )}
          {showParams ? 'Hide' : 'Show'}
        </button>
      </PanelHeader>
      {presetToolbar}
      {showParams ? (
        <PanelContent className="max-h-[min(56vh,680px)] overflow-y-auto px-4 py-2.5">
          <div className="grid content-start gap-3 lg:grid-cols-2">
            {inputSchema.map((input) => {
              const override = paramOverrides[input.id]
              const options = buildSelectOptions(input)
              const inputType = resolveInputParamType(input)
              const isBoolean = isBooleanInputType(inputType)
              const numericStep = input.step || (inputType === 'float' || inputType === 'price' ? 0.1 : 1)
              const isReadonly = !override || override.kind === 'readonly'
              const isEnabled = !isReadonly && override.enabled
              const cardTone = isEnabled
                ? 'border-[hsl(var(--primary)/0.14)] bg-[hsl(var(--surface-soft)/0.16)]'
                : isReadonly
                  ? 'border-border/60 bg-[hsl(var(--surface-soft)/0.12)]'
                  : 'border-border/60 bg-[hsl(var(--surface-soft)/0.08)]'

              return (
                <div
                  key={input.id}
                  className={cn(
                    'rounded-[14px] border px-3 py-3 transition',
                    cardTone,
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      {isReadonly ? (
                        <div className="text-sm font-medium leading-none text-foreground">{input.title || input.id}</div>
                      ) : (
                        <Checkbox
                          checked={isEnabled}
                          onChange={(checked) => setParamEnabled(input.id, checked)}
                          label={input.title || input.id}
                          className="items-center"
                          labelClassName="text-sm font-medium leading-none"
                        />
                      )}
                    </div>
                    {isReadonly ? (
                      <span className="inline-flex items-center rounded-[10px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2.5 py-1 text-[11px] text-muted-foreground">
                        Fixed
                      </span>
                    ) : !isEnabled ? (
                      <span className="inline-flex items-center rounded-[10px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1 text-[11px] text-muted-foreground">
                        Off
                      </span>
                    ) : null}
                  </div>

                  {isEnabled && override.kind === 'numeric' ? (
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                      <ParamField label="From">
                        {renderSpinEdit(override.min ?? 0, (next) => updateNumericOverride(input.id, 'min', next), {
                          min: input.min,
                          max: input.max,
                          step: numericStep,
                          fallbackValue: override.min ?? 0,
                          className: 'w-full',
                        })}
                      </ParamField>
                      <ParamField label="To">
                        {renderSpinEdit(override.max ?? 100, (next) => updateNumericOverride(input.id, 'max', next), {
                          min: input.min,
                          max: input.max,
                          step: numericStep,
                          fallbackValue: override.max ?? 100,
                          className: 'w-full',
                        })}
                      </ParamField>
                      <ParamField label="Step">
                        {renderSpinEdit(override.step ?? 1, (next) => updateNumericOverride(input.id, 'step', next), {
                          min: input.step ? Math.min(input.step, override.step ?? input.step) : undefined,
                          step: numericStep,
                          fallbackValue: override.step ?? 1,
                          className: 'w-full',
                        })}
                      </ParamField>
                    </div>
                  ) : null}

                  {isEnabled && override.kind === 'select' ? (
                    <div className="mt-3">
                      {isBoolean ? (
                        <BooleanChoiceGroup
                          selectedValues={override.options ?? []}
                          onToggle={(option) => toggleSelectOption(input.id, option, true)}
                          trueLabel={optionLabel(true)}
                          falseLabel={optionLabel(false)}
                        />
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          {options.map((option) => {
                            const selected = (override.options ?? []).some(
                              (item) => optionValueKey(item) === optionValueKey(option)
                            )
                            return (
                              <ChoiceChip
                                key={optionValueKey(option)}
                                active={selected}
                                onClick={() => toggleSelectOption(input.id, option, false)}
                              >
                                {optionLabel(option)}
                              </ChoiceChip>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {isReadonly ? (
                    <div className="mt-3 text-xs text-muted-foreground/90">
                      Uses the strategy-defined value and is not included in the scan.
                    </div>
                  ) : null}

                  {!isReadonly && !isEnabled ? (
                    <div className="mt-3 text-xs text-muted-foreground/90">
                      Excluded from this optimization grid.
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </PanelContent>
      ) : null}
    </Panel>
  )
}
