import { useEffect, useRef } from 'react'
import { useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import type { InputSchema } from '../../lib/api'
import { ChevronDown } from 'lucide-react'
import { NumericInput } from './SettingsControls'

export default function InputsTab() {
  const { inputsSchema, inputValues, setInputValue, lastCompileKey } = useAppStore(
    (state) => ({
      inputsSchema: state.inputsSchema,
      inputValues: state.inputValues,
      setInputValue: state.setInputValue,
      lastCompileKey: state.lastCompileKey,
    }),
    shallow
  )

  const inputs: InputSchema[] = inputsSchema || []
  const fallbackSchemaRef = useRef<InputSchema[]>(inputs)
  const lastCompileKeyRef = useRef<string | null>(lastCompileKey)

  useEffect(() => {
    if (inputs.length > 0) {
      fallbackSchemaRef.current = inputs
    } else if (lastCompileKeyRef.current !== lastCompileKey) {
      fallbackSchemaRef.current = []
    }
    lastCompileKeyRef.current = lastCompileKey
  }, [inputs, lastCompileKey])

  const formatBooleanValue = (raw: unknown) =>
    raw === true || raw === 'true' || raw === 1 || raw === '1'

  const renderBooleanInput = (input: InputSchema, value: unknown) => {
    const isTrue = formatBooleanValue(value)
    const isFalse = !isTrue
    const toggleButtonBase =
      'h-8 min-w-16 rounded-[6px] border px-3 text-[12px] font-medium transition-colors'
    return (
      <div key={input.id} className="flex items-center gap-4 py-2">
        <span className={`w-[100px] ${labelClass}`}>{input.title || input.id}</span>
        <div className="flex rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] p-1">
          <button
            type="button"
            onClick={() => setInputValue(input.id, true)}
            className={`${toggleButtonBase} ${
              isTrue
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
                : 'border-transparent text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
            }`}
            title={`Set ${input.title || input.id} to true`}
          >
            True
          </button>
          <button
            type="button"
            onClick={() => setInputValue(input.id, false)}
            className={`${toggleButtonBase} ${
              isFalse
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary)/0.16)] text-[hsl(var(--primary))]'
                : 'border-transparent text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--surface-soft))]'
            }`}
            title={`Set ${input.title || input.id} to false`}
          >
            False
          </button>
        </div>
      </div>
    )
  }

  const visibleInputs = inputs.length > 0 ? inputs : fallbackSchemaRef.current

  if (visibleInputs.length === 0) {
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

  const baseInputClass = "h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
  const selectClass = "h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 pr-7 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 cursor-pointer appearance-none"
  const selectIconClass = "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]"
  const labelClass = "text-[13px] text-[hsl(var(--foreground))]"
  const mutedClass = "text-[13px] text-[hsl(var(--muted-foreground))]"

  const renderInput = (input: InputSchema) => {
    const value = getValue(input)

    switch (input.type) {
      case 'bool':
        return renderBooleanInput(input, value)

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
              <div className="relative min-w-[120px]">
                <select
                  value={value as string}
                  onChange={(e) => setInputValue(input.id, e.target.value)}
                  className={selectClass}
                >
                  {input.options.map((opt: string) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
                <ChevronDown className={selectIconClass} />
              </div>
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
              className="h-8 w-12 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] cursor-pointer"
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
      {visibleInputs.map((input) => renderInput(input))}
    </div>
  )
}
