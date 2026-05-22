import type { InputSchema } from '../../lib/api'
import { useI18n } from '../../i18n'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../../lib/pineInputs'
import ColorInput from '../ui/ColorInput'
import Input from '../ui/Input'
import Select from '../ui/Select'
import Textarea from '../ui/Textarea'
import { NumericInput } from './SettingsControls'
import { formatBooleanInputValue } from './inputsTabModel'

type InputControlProps = {
  input: InputSchema
  value: unknown
  availableSymbols: string[]
  availableTimeframes: string[]
  onChange: (inputId: string, value: unknown) => void
}

const selectClassName = 'min-w-[120px] h-8 rounded-[6px] px-2.5 py-0 text-[13px] focus-visible:ring-0'

function BooleanInputControl({
  input,
  value,
  disabled,
  onChange,
}: {
  input: InputSchema
  value: unknown
  disabled: boolean
  onChange: (inputId: string, value: unknown) => void
}) {
  const { t } = useI18n()
  const isTrue = formatBooleanInputValue(value)
  const isFalse = !isTrue
  const toggleButtonBase =
    'h-8 min-w-[84px] rounded-[8px] border px-3 text-[12px] font-medium transition-colors'

  return (
    <div className={`inline-flex items-center gap-1 ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
      <button
        type="button"
        onClick={() => onChange(input.id, true)}
        className={`${toggleButtonBase} ${
          isTrue
            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
            : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
        }`}
        title={t('settings.inputs.setBooleanTrue', { name: input.title || input.id })}
      >
        {t('settings.inputs.true')}
      </button>
      <button
        type="button"
        onClick={() => onChange(input.id, false)}
        className={`${toggleButtonBase} ${
          isFalse
            ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
            : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
        }`}
        title={t('settings.inputs.setBooleanFalse', { name: input.title || input.id })}
      >
        {t('settings.inputs.false')}
      </button>
    </div>
  )
}

export default function InputControl({
  input,
  value,
  availableSymbols,
  availableTimeframes,
  onChange,
}: InputControlProps) {
  const inputType = resolveInputParamType(input)
  const disabled = input.active === false
  const selectOptions = getInputSelectOptions(inputType, input.options)
  const timeframeOptions =
    inputType === 'timeframe'
      ? selectOptions.length > 0
        ? selectOptions
        : availableTimeframes
      : selectOptions
  const symbolOptions = input.options ?? []
  const symbolListId = `symbol-input-${input.id}`

  switch (inputType) {
    case 'bool':
      return (
        <BooleanInputControl
          input={input}
          value={value}
          disabled={disabled}
          onChange={onChange}
        />
      )

    case 'int':
    case 'float':
    case 'price':
      return (
        <NumericInput
          value={value as number}
          min={input.min}
          max={input.max}
          step={input.step || (inputType === 'float' || inputType === 'price' ? 0.1 : 1)}
          fallbackValue={input.default as number}
          showStepper
          stepperVisibility="always"
          size="sm"
          disabled={disabled}
          onChange={(num) => onChange(input.id, inputType === 'int' ? Math.trunc(num) : num)}
          className="w-full"
        />
      )

    case 'source':
    case 'enum':
      if (selectOptions.length > 0) {
        return (
          <Select
            aria-label={input.title || input.id}
            value={String(value)}
            onChange={(event) =>
              onChange(input.id, resolveTypedInputOptionValue(selectOptions, event.target.value))
            }
            className={selectClassName}
            disabled={disabled}
          >
            {selectOptions.map((option) => (
              <option key={String(option)} value={String(option)}>
                {String(option)}
              </option>
            ))}
          </Select>
        )
      }
      return (
        <Input
          type="text"
          value={String(value ?? '')}
          onChange={(event) => onChange(input.id, event.target.value)}
          size="sm"
          className="w-full"
          disabled={disabled}
        />
      )

    case 'timeframe':
      if (timeframeOptions.length > 0) {
        return (
          <Select
            aria-label={input.title || input.id}
            value={String(value)}
            onChange={(event) =>
              onChange(input.id, resolveTypedInputOptionValue(timeframeOptions, event.target.value))
            }
            className={selectClassName}
            disabled={disabled}
          >
            {timeframeOptions.map((option) => (
              <option key={String(option)} value={String(option)}>
                {String(option)}
              </option>
            ))}
          </Select>
        )
      }
      return (
        <Input
          type="text"
          value={String(value ?? '')}
          onChange={(event) => onChange(input.id, event.target.value)}
          size="sm"
          className="w-full font-mono"
          disabled={disabled}
        />
      )

    case 'symbol':
      if (symbolOptions.length > 0) {
        return (
          <Select
            aria-label={input.title || input.id}
            value={String(value)}
            onChange={(event) =>
              onChange(input.id, resolveTypedInputOptionValue(symbolOptions, event.target.value))
            }
            className={selectClassName}
            disabled={disabled}
          >
            {symbolOptions.map((option) => (
              <option key={String(option)} value={String(option)}>
                {String(option)}
              </option>
            ))}
          </Select>
        )
      }
      return (
        <>
          <Input
            type="text"
            list={availableSymbols.length > 0 ? symbolListId : undefined}
            value={String(value ?? '')}
            onChange={(event) => onChange(input.id, event.target.value)}
            size="sm"
            className="w-full font-mono"
            disabled={disabled}
          />
          {availableSymbols.length > 0 ? (
            <datalist id={symbolListId}>
              {availableSymbols.map((symbol) => (
                <option key={symbol} value={symbol} />
              ))}
            </datalist>
          ) : null}
        </>
      )

    case 'text_area':
      return (
        <Textarea
          value={String(value ?? '')}
          onChange={(event) => onChange(input.id, event.target.value)}
          className="min-h-[88px] resize-y"
          disabled={disabled}
        />
      )

    case 'string':
      if (selectOptions.length > 0) {
        return (
          <Select
            aria-label={input.title || input.id}
            value={String(value)}
            onChange={(event) =>
              onChange(input.id, resolveTypedInputOptionValue(selectOptions, event.target.value))
            }
            className={selectClassName}
            disabled={disabled}
          >
            {selectOptions.map((option) => (
              <option key={String(option)} value={String(option)}>
                {String(option)}
              </option>
            ))}
          </Select>
        )
      }
      if (typeof value === 'string' && value.includes('\n')) {
        return (
          <Textarea
            value={String(value ?? '')}
            onChange={(event) => onChange(input.id, event.target.value)}
            className="min-h-[88px] resize-y"
            disabled={disabled}
          />
        )
      }
      return (
        <Input
          type="text"
          value={String(value ?? '')}
          onChange={(event) => onChange(input.id, event.target.value)}
          size="sm"
          className="w-full"
          disabled={disabled}
        />
      )

    case 'session':
      return (
        <Input
          type="text"
          value={String(value ?? '')}
          onChange={(event) => onChange(input.id, event.target.value)}
          size="sm"
          className="w-full font-mono"
          placeholder="0930-1600"
          disabled={disabled}
        />
      )

    case 'time':
      return (
        <Input
          type="datetime-local"
          value={timestampToLocalInputValue(value)}
          onChange={(event) =>
            onChange(input.id, localInputValueToTimestamp(event.target.value, value))
          }
          size="sm"
          className="w-full"
          disabled={disabled}
        />
      )

    case 'color':
      return (
        <ColorInput
          value={colorValueToHex(value)}
          onChange={(nextColor) => onChange(input.id, hexToColorValue(nextColor))}
          className="h-8 w-full rounded-[6px] px-2.5"
          swatchClassName="h-4 w-4 rounded-[4px]"
          ariaLabel={input.title || input.id}
          disabled={disabled}
        />
      )

    default:
      return <span className="text-[13px] text-[hsl(var(--muted-foreground))]">{String(value)}</span>
  }
}
