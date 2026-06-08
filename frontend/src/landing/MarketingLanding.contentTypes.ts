import type { LucideIcon } from 'lucide-react'
import type { TranslationKey } from '../i18n'

export type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string

export type IconCard = {
  icon: LucideIcon
  title: string
  copy: string
}

export type ReportSampleTone = 'good' | 'warn' | 'bad'

export type ReportSample = {
  icon: LucideIcon
  eyebrow: string
  title: string
  source: string
  verdict: string
  tone: ReportSampleTone
  summary: string
  metrics: Array<{
    label: string
    value: string
  }>
  evidence: Array<{
    label: string
    detail: string
    tone: ReportSampleTone
  }>
}
