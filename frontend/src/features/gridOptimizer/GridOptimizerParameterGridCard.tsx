import type { ReactNode } from 'react'
import type { InputSchemaItem } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { resolveInputLabel, resolveInputParamType } from '../../lib/pineInputs'
import Checkbox from '../../components/ui/Checkbox'
import type { OptimizerSelectOption, ParamOverride } from './types'
import type { SpinEditRenderer } from './gridOptimizerBuilderSetupShared'

type GridOptimizerParameterGridCardProps = {
  buildSelectOptions: (input: InputSchemaItem) => OptimizerSelectOption[]
  input: InputSchemaItem
  isBooleanInputType: (value: string) => boolean
  optionLabel: (value: OptimizerSelectOption) => string
  optionValueKey: (value: OptimizerSelectOption) => string
  override: ParamOverride | undefined
  renderSpinEdit: SpinEditRenderer
  setParamEnabled: (inputId: string, enabled: boolean) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step' | 'fixedValue', value: number) => void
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
          : 'border-border/80 bg-[hsl(var(--surface-soft)/0.26)] text-foreground/86 hover:border-primary/20 hover:text-foreground',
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
  falseLabel,
  onToggle,
  selectedValues,
  trueLabel,
}: {
  falseLabel: string
  onToggle: (option: boolean) => void
  selectedValues: OptimizerSelectOption[]
  trueLabel: string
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

export default function GridOptimizerParameterGridCard({
  buildSelectOptions,
  input,
  isBooleanInputType,
  optionLabel,
  optionValueKey,
  override,
  renderSpinEdit,
  setParamEnabled,
  toggleSelectOption,
  updateNumericOverride,
}: GridOptimizerParameterGridCardProps) {
  const { t } = useI18n()
  const options = buildSelectOptions(input)
  const inputType = resolveInputParamType(input)
  const inputLabel = resolveInputLabel(input)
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
    <div className={cn('rounded-[14px] border px-3 py-3 transition', cardTone)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {isReadonly ? (
            <div className="text-sm font-medium leading-none text-foreground">
              {inputLabel}
            </div>
          ) : (
            <Checkbox
              checked={isEnabled}
              onChange={(checked) => setParamEnabled(input.id, checked)}
              label={inputLabel}
              className="items-center"
              labelClassName="text-sm font-medium leading-none"
            />
          )}
        </div>
        {isReadonly ? (
          <span className="inline-flex items-center rounded-[10px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2.5 py-1 text-[11px] text-muted-foreground">
            {t('scan.parameter.fixed')}
          </span>
        ) : !isEnabled ? (
          <span className="inline-flex items-center rounded-[10px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1 text-[11px] text-muted-foreground">
            {t('scan.parameter.off')}
          </span>
        ) : null}
      </div>

      {isEnabled && override.kind === 'numeric' ? (
        <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
          <ParamField label={t('scan.parameter.from')}>
            {renderSpinEdit(override.min ?? 0, (next) => updateNumericOverride(input.id, 'min', next), {
              min: input.min,
              max: input.max,
              step: numericStep,
              fallbackValue: override.min ?? 0,
              className: 'w-full',
            })}
          </ParamField>
          <ParamField label={t('scan.parameter.to')}>
            {renderSpinEdit(override.max ?? 100, (next) => updateNumericOverride(input.id, 'max', next), {
              min: input.min,
              max: input.max,
              step: numericStep,
              fallbackValue: override.max ?? 100,
              className: 'w-full',
            })}
          </ParamField>
          <ParamField label={t('scan.parameter.step')}>
            {renderSpinEdit(override.step ?? 1, (next) => updateNumericOverride(input.id, 'step', next), {
              min: input.step ? Math.min(input.step, override.step ?? input.step) : undefined,
              step: numericStep,
              fallbackValue: override.step ?? 1,
              className: 'w-full',
            })}
          </ParamField>
        </div>
      ) : null}

      {!isEnabled && override?.kind === 'numeric' ? (
        <div className="mt-3 max-w-[240px]">
          <ParamField label={t('scan.parameter.fixedValue')}>
            {renderSpinEdit(override.fixedValue ?? 0, (next) => updateNumericOverride(input.id, 'fixedValue', next), {
              min: input.min,
              max: input.max,
              step: numericStep,
              fallbackValue: override.fixedValue ?? 0,
              className: 'w-full',
            })}
          </ParamField>
        </div>
      ) : null}

      {override?.kind === 'select' && (isEnabled || !isReadonly) ? (
        <div className="mt-3">
          {!isEnabled ? (
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t('scan.parameter.fixedValue')}
            </div>
          ) : null}
          {isBoolean ? (
            <BooleanChoiceGroup
              selectedValues={override.options ?? []}
              onToggle={(option) => toggleSelectOption(input.id, option, !isEnabled)}
              trueLabel={optionLabel(true)}
              falseLabel={optionLabel(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {options.map((option) => {
                const selected = (override.options ?? []).some(
                  (item) => optionValueKey(item) === optionValueKey(option),
                )
                return (
                  <ChoiceChip
                    key={optionValueKey(option)}
                    active={selected}
                    onClick={() => toggleSelectOption(input.id, option, !isEnabled)}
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
          {t('scan.parameter.readonlyHelp')}
        </div>
      ) : null}

      {!isReadonly && !isEnabled ? (
        <div className="mt-3 text-xs text-muted-foreground/90">
          {t('scan.parameter.disabledHelp')}
        </div>
      ) : null}
    </div>
  )
}
