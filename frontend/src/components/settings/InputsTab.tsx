import { useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import type { InputSchema } from '../../lib/api'
import { NumericInput, SettingsCheckbox } from './SettingsControls'

export default function InputsTab() {
  const { inputsSchema, inputValues, setInputValue } = useAppStore(
    (state) => ({
      inputsSchema: state.inputsSchema,
      inputValues: state.inputValues,
      setInputValue: state.setInputValue,
    }),
    shallow
  )

  const inputs: InputSchema[] = inputsSchema || []

  if (inputs.length === 0) {
    return (
      <div className="p-4 text-[hsl(var(--muted-foreground))] text-[13px]">
        No inputs defined in this script.
      </div>
    )
  }

  const getValue = (input: InputSchema) => {
    if (inputValues[input.id] !== undefined) {
      return inputValues[input.id]
    }
    return input.default
  }

  const baseInputClass = "h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
  const selectClass = "h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 pr-7 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 cursor-pointer appearance-none bg-[url('data:image/svg+xml;charset=UTF-8,%3csvg%20xmlns%3d%22http%3a%2f%2fwww.w3.org%2f2000%2fsvg%22%20width%3d%2210%22%20height%3d%226%22%20viewBox%3d%220%200%2010%206%22%3e%3cpath%20fill%3d%22%239A9A9A%22%20d%3d%22M1%201l4%204%204-4z%22%2f%3e%3c%2fsvg%3e')] bg-no-repeat bg-[right_8px_center] bg-[length:10px_6px]"
  const labelClass = "text-[13px] text-[hsl(var(--foreground))]"
  const mutedClass = "text-[13px] text-[hsl(var(--muted-foreground))]"

  const renderInput = (input: InputSchema) => {
    const value = getValue(input)

    switch (input.type) {
      case 'bool':
        return (
          <SettingsCheckbox
            key={input.id}
            checked={Boolean(value)}
            onChange={(checked) => setInputValue(input.id, checked)}
            className="py-2"
            labelClassName={labelClass}
          >
            {input.title || input.id}
          </SettingsCheckbox>
        )

      case 'int':
      case 'float':
        return (
          <div key={input.id} className="flex items-center gap-4 py-2">
            <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
            <NumericInput
              value={value as number}
              min={input.min}
              max={input.max}
              step={input.step || (input.type === 'float' ? 0.1 : 1)}
              fallbackValue={input.default as number}
              showStepper={false}
              onChange={(num) =>
                setInputValue(input.id, input.type === 'int' ? Math.trunc(num) : num)
              }
              className="w-[120px]"
            />
          </div>
        )

      case 'string':
        if (input.options && input.options.length > 0) {
          return (
            <div key={input.id} className="flex items-center gap-4 py-2">
              <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
              <select
                value={value as string}
                onChange={(e) => setInputValue(input.id, e.target.value)}
                className={`${selectClass} min-w-[120px]`}
              >
                {input.options.map((opt: string) => (
                  <option key={opt} value={opt}>{opt}</option>
                ))}
              </select>
            </div>
          )
        }
        return (
          <div key={input.id} className="flex items-center gap-4 py-2">
            <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
            <input
              type="text"
              value={value as string}
              onChange={(e) => setInputValue(input.id, e.target.value)}
              className={`${baseInputClass} w-[120px]`}
            />
          </div>
        )

      case 'color':
        return (
          <div key={input.id} className="flex items-center gap-4 py-2">
            <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
            <input
              type="color"
              value={value as string}
              onChange={(e) => setInputValue(input.id, e.target.value)}
              className="h-8 w-12 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] cursor-pointer"
            />
          </div>
        )

      default:
        return (
          <div key={input.id} className="flex items-center gap-4 py-2">
            <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
            <span className={mutedClass}>{String(value)}</span>
          </div>
        )
    }
  }

  return (
    <div className="px-4 pt-3">
      {inputs.map((input) => renderInput(input))}
    </div>
  )
}
