import type { ReactNode } from 'react'

export type SpinEditOptions = {
  min?: number
  max?: number
  step?: number
  fallbackValue?: number
  className?: string
  align?: 'left' | 'center' | 'right'
}

export type SpinEditRenderer = (
  value: number,
  onChange: (next: number) => void,
  options?: SpinEditOptions,
) => ReactNode

export type ScriptOption = { id: string; name: string; kind?: string | null }

export const builderFieldLabelClass =
  'block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground'

export const builderSectionClass =
  'rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-4 py-3.5'
