import { Loader2 } from 'lucide-react'
import type { InputSchemaItem } from '../../lib/api'
import { useI18n } from '../../i18n'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputLabel,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../../lib/pineInputs'
import { NumericInput } from '../settings/SettingsControls'
import ColorInput from '../ui/ColorInput'
import Input from '../ui/Input'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import Select from '../ui/Select'
import Textarea from '../ui/Textarea'
import { BooleanPills, InputCard } from './BotBuilderUi'

type BotBuilderInputsPanelProps = {
  availableInputTimeframes: string[]
  inputSchema: InputSchemaItem[]
  inputValues: Record<string, unknown>
  isLoadingInputs: boolean
  isLoadingSetup: boolean
  onInputValueChange: (id: string, value: unknown) => void
  symbols: string[]
}

export function BotBuilderInputsPanel({
  availableInputTimeframes,
  inputSchema,
  inputValues,
  isLoadingInputs,
  isLoadingSetup,
  onInputValueChange,
  symbols,
}: BotBuilderInputsPanelProps) {
  const { t } = useI18n()
  return (
    <Panel className="min-h-0">
      <PanelHeader className="px-4 py-3">
        <div className="flex items-center gap-3">
          <PanelTitle className="text-sm">{t('botBuilder.scriptInputs')}</PanelTitle>
          {isLoadingInputs ? (
            <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 size={13} className="animate-spin" />
              {t('botBuilder.loadingInputs')}
            </div>
          ) : null}
        </div>
      </PanelHeader>
      <PanelContent className="min-h-0 px-4 py-4">
        {isLoadingSetup ? (
          <div className="flex min-h-[220px] items-center justify-center text-sm text-muted-foreground">
            {t('botBuilder.loadingBuilder')}
          </div>
        ) : inputSchema.length === 0 ? (
          <div className="rounded-[16px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.16)] px-4 py-10 text-center">
            <div className="text-sm font-medium text-foreground">{t('botBuilder.noEditableInputs')}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {t('botBuilder.noEditableInputsCopy')}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {inputSchema.map((input) => {
              const value = inputValues[input.id] ?? input.default_value
              const label = resolveInputLabel(input)
              const inputType = resolveInputParamType(input)
              const selectOptions = getInputSelectOptions(inputType, input.options)
              const timeframeSelectOptions =
                inputType === 'timeframe'
                  ? selectOptions.length > 0
                    ? selectOptions
                    : availableInputTimeframes
                  : selectOptions
              const symbolOptions = input.options ?? []
              const symbolListId = `bot-input-symbol-${input.id}`

              if (inputType === 'bool' || inputType === 'boolean') {
                return (
                  <InputCard key={input.id} label={label}>
                    <BooleanPills
                      value={Boolean(value)}
                      onChange={(nextValue) => onInputValueChange(input.id, nextValue)}
                    />
                  </InputCard>
                )
              }

              if (inputType === 'timeframe' && timeframeSelectOptions.length > 0) {
                return (
                  <InputCard key={input.id} label={label}>
                    <Select
                      value={String(value)}
                      onChange={(event) =>
                        onInputValueChange(
                          input.id,
                          resolveTypedInputOptionValue(timeframeSelectOptions, event.target.value),
                        )
                      }
                      className="w-full px-2 py-1 text-sm"
                    >
                      {timeframeSelectOptions.map((option) => (
                        <option key={String(option)} value={String(option)}>
                          {String(option)}
                        </option>
                      ))}
                    </Select>
                  </InputCard>
                )
              }

              if (selectOptions.length > 0) {
                return (
                  <InputCard key={input.id} label={label}>
                    <Select
                      value={String(value)}
                      onChange={(event) =>
                        onInputValueChange(
                          input.id,
                          resolveTypedInputOptionValue(selectOptions, event.target.value),
                        )
                      }
                      className="w-full px-2 py-1 text-sm"
                    >
                      {selectOptions.map((option) => (
                        <option key={String(option)} value={String(option)}>
                          {String(option)}
                        </option>
                      ))}
                    </Select>
                  </InputCard>
                )
              }

              if (inputType === 'symbol') {
                if (symbolOptions.length > 0) {
                  return (
                    <InputCard key={input.id} label={label}>
                      <Select
                        value={String(value)}
                        onChange={(event) =>
                          onInputValueChange(
                            input.id,
                            resolveTypedInputOptionValue(symbolOptions, event.target.value),
                          )
                        }
                        className="w-full px-2 py-1 text-sm"
                      >
                        {symbolOptions.map((option) => (
                          <option key={String(option)} value={String(option)}>
                            {String(option)}
                          </option>
                        ))}
                      </Select>
                    </InputCard>
                  )
                }

                return (
                  <InputCard key={input.id} label={label}>
                    <div>
                      <Input
                        type="text"
                        list={symbols.length > 0 ? symbolListId : undefined}
                        value={String(value ?? '')}
                        onChange={(event) => onInputValueChange(input.id, event.target.value)}
                        size="sm"
                        className="font-mono"
                      />
                      {symbols.length > 0 ? (
                        <datalist id={symbolListId}>
                          {symbols.map((item) => (
                            <option key={item} value={item} />
                          ))}
                        </datalist>
                      ) : null}
                    </div>
                  </InputCard>
                )
              }

              if (inputType === 'color') {
                return (
                  <InputCard key={input.id} label={label}>
                    <ColorInput
                      value={colorValueToHex(value)}
                      onChange={(nextColor) =>
                        onInputValueChange(input.id, hexToColorValue(nextColor))
                      }
                      className="h-9"
                      ariaLabel={label}
                    />
                  </InputCard>
                )
              }

              if (inputType === 'time') {
                return (
                  <InputCard key={input.id} label={label}>
                    <Input
                      type="datetime-local"
                      value={timestampToLocalInputValue(value)}
                      onChange={(event) =>
                        onInputValueChange(
                          input.id,
                          localInputValueToTimestamp(event.target.value, value),
                        )
                      }
                      size="sm"
                    />
                  </InputCard>
                )
              }

              if (inputType === 'session') {
                return (
                  <InputCard key={input.id} label={label}>
                    <Input
                      type="text"
                      value={String(value ?? '')}
                      onChange={(event) => onInputValueChange(input.id, event.target.value)}
                      placeholder="0930-1600"
                      size="sm"
                      className="font-mono"
                    />
                  </InputCard>
                )
              }

              if (inputType === 'text_area') {
                return (
                  <InputCard key={input.id} label={label}>
                    <Textarea
                      value={String(value ?? '')}
                      onChange={(event) => onInputValueChange(input.id, event.target.value)}
                      className="min-h-[108px]"
                    />
                  </InputCard>
                )
              }

              const numericValue = typeof value === 'number' ? value : Number(value)
              const isNumeric = Number.isFinite(numericValue)

              if (isNumeric || inputType === 'price') {
                return (
                  <InputCard key={input.id} label={label}>
                    <NumericInput
                      value={isNumeric ? numericValue : Number(input.default_value ?? 0)}
                      min={input.min}
                      max={input.max}
                      step={input.step ?? (inputType === 'price' ? 0.1 : 1)}
                      fallbackValue={
                        typeof input.default_value === 'number' ? input.default_value : 0
                      }
                      size="md"
                      stepperVisibility="always"
                      align="right"
                      onChange={(nextValue) => onInputValueChange(input.id, nextValue)}
                      className="w-full"
                    />
                  </InputCard>
                )
              }

              return (
                <InputCard key={input.id} label={label}>
                  <Input
                    type="text"
                    value={String(value ?? '')}
                    onChange={(event) => onInputValueChange(input.id, event.target.value)}
                    size="sm"
                  />
                </InputCard>
              )
            })}
          </div>
        )}
      </PanelContent>
    </Panel>
  )
}
