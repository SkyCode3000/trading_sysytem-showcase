import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CheckCircle2, Globe2 } from 'lucide-react'
import { useI18n, type AppLanguage } from '../i18n'
import {
  heatmapCells,
  type IconCard,
  type ReportSample,
  type ReportSampleTone,
} from './MarketingLanding.content'
import type { MarketingLandingContent } from './MarketingLanding.types'

type PreviewMetric = MarketingLandingContent['validationPreview']['metrics'][number]

export function LanguageSwitcher({
  language,
  languages,
  label,
  onChange,
}: {
  language: AppLanguage
  languages: Array<{ code: AppLanguage; nativeLabel: string }>
  label: string
  onChange: (language: AppLanguage) => void
}) {
  const [open, setOpen] = useState(false)
  const switcherRef = useRef<HTMLDivElement | null>(null)
  const activeLanguage = languages.find((item) => item.code === language) ?? languages[0]

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && switcherRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={switcherRef} className="marketing-language-switcher">
      <span className="sr-only">{label}</span>
      <button
        type="button"
        className="marketing-language-trigger"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Globe2 className="h-4 w-4" aria-hidden="true" />
        <span>{activeLanguage?.nativeLabel ?? language}</span>
        <span className="marketing-language-chevron" aria-hidden="true" />
      </button>
      {open ? (
        <div className="marketing-language-menu" role="listbox" aria-label={label}>
          {languages.map((item) => {
            const selected = item.code === language
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={selected}
                className="marketing-language-option"
                onClick={() => {
                  onChange(item.code)
                  setOpen(false)
                }}
              >
                <span>{item.nativeLabel}</span>
                {selected ? <span className="marketing-language-check" aria-hidden="true" /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

export function SectionLabel({ children }: { children: string }) {
  return (
    <div className="marketing-section-label">
      <span className="marketing-section-label-line" aria-hidden="true" />
      {children}
    </div>
  )
}

export function FeatureCard({ item }: { item: IconCard }) {
  return (
    <div className="marketing-card p-5">
      <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-white/8 text-emerald-100">
        <item.icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-5 text-xl font-semibold text-white">{item.title}</h3>
      <p className="mt-3 text-sm leading-6 text-white/62">{item.copy}</p>
    </div>
  )
}

export function MiniFeature({
  item,
  variant = 'default',
}: {
  item: IconCard
  variant?: 'default' | 'compact' | 'highlight' | 'wide'
}) {
  return (
    <div className={`mini-feature mini-feature-${variant}`}>
      <div className="mini-feature-icon">
        <item.icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-base font-semibold text-white">{item.title}</h3>
        <p className="mt-2 text-sm leading-6 text-white/60">{item.copy}</p>
      </div>
    </div>
  )
}

export function ValidationPreview({
  preview,
}: {
  preview: MarketingLandingContent['validationPreview']
}) {
  return (
    <div className="validation-preview p-4 sm:p-5">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <div className="text-sm font-semibold text-white">{preview.title}</div>
          <div className="mt-1 text-xs text-white/48">{preview.subtitle}</div>
        </div>
        <StatusPill tone="good" label={preview.status} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_0.82fr]">
        <div className="report-grid rounded-lg border border-white/10 bg-black/18 p-4">
          <div className="heatmap-grid">
            {heatmapCells.map((cell, index) => (
              <div
                key={index}
                className="heatmap-cell"
                style={{ background: cell.color, opacity: 0.65 + cell.score * 0.35 } as CSSProperties}
              />
            ))}
          </div>
        </div>

        <div className="space-y-3">
          {preview.metrics.map((item) => (
            <MetricLine
              key={item.label}
              label={item.label}
              value={item.value}
              pct={item.pct}
              tone={item.tone}
            />
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {preview.stats.map(([value, label]) => (
          <div key={label} className="rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="text-xl font-semibold text-white">{value}</div>
            <div className="mt-1 text-xs text-white/48">{label}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function ProductEvidencePanel({ rows }: { rows: MarketingLandingContent['productEvidenceRows'] }) {
  const { t } = useI18n()

  return (
    <div className="product-evidence-panel">
      <div className="border-b border-white/10 pb-4">
        <div className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-100">
          {t('landing.product.evidence.kicker')}
        </div>
        <h3 className="mt-3 text-xl font-semibold leading-tight text-white">
          {t('landing.product.evidence.title')}
        </h3>
        <p className="mt-2 text-sm leading-6 text-white/56">
          {t('landing.product.evidence.copy')}
        </p>
      </div>

      <div className="product-evidence-list">
        {rows.map(([label, title, text], index) => (
          <div key={label} className="product-evidence-row">
            <div className="product-evidence-marker" aria-hidden="true">
              <span>{String(index + 1).padStart(2, '0')}</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-3">
                <span className="product-evidence-label">{label}</span>
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />
              </div>
              <h4 className="mt-1 text-sm font-semibold text-white">{title}</h4>
              <p className="mt-1 text-xs leading-5 text-white/50">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function BotOpsPreview({ preview }: { preview: MarketingLandingContent['botOpsPreview'] }) {
  return (
    <div className="validation-preview overflow-hidden p-5 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-white">{preview.title}</div>
          <div className="mt-1 text-sm text-white/52">{preview.subtitle}</div>
        </div>
        <StatusPill tone="good" label={preview.status} />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {preview.metricCards.map(([label, value, subcopy]) => (
          <div key={label} className="rounded-lg border border-white/10 bg-white/5 p-4">
            <div className="text-xs font-semibold uppercase text-white/44">{label}</div>
            <div className="mt-2 text-2xl font-semibold text-white">{value}</div>
            <div className="mt-1 text-xs text-white/46">{subcopy}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="rounded-lg border border-white/10 bg-black/18 p-4">
          <div className="flex items-center justify-between text-xs text-white/48">
            <span>{preview.controlLoopLabel}</span>
            <span>{preview.controlLoopCadence}</span>
          </div>
          <div className="mt-4 space-y-3">
            {preview.controlMetrics.map((item) => (
              <MetricLine
                key={item.label}
                label={item.label}
                value={item.value}
                pct={item.pct}
                tone={item.tone}
              />
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-white/[0.035] p-4">
          <div className="text-xs font-semibold uppercase text-white/44">{preview.logTitle}</div>
          <div className="mt-4 space-y-3 font-mono text-xs text-white/62">
            {preview.logLines.map((line) => (
              <div key={line} className="flex gap-3 rounded-md bg-black/16 px-3 py-2">
                <span className="text-emerald-200">{preview.logStatus}</span>
                <span>{line}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

export function ReportSampleCard({ sample }: { sample: ReportSample }) {
  const { t } = useI18n()

  return (
    <article className={`sample-report-card sample-report-card-${sample.tone}`}>
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/8 text-emerald-100">
              <sample.icon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-[0.16em] text-white/44">
                {sample.eyebrow}
              </div>
              <h3 className="mt-1 text-xl font-semibold text-white">{sample.title}</h3>
            </div>
          </div>
          <p className="mt-4 text-sm leading-6 text-white/62">{sample.summary}</p>
        </div>
        <StatusPill tone={sample.tone} label={sample.verdict} />
      </div>

      <div className="mt-5 rounded-lg border border-white/10 bg-black/18 px-4 py-3 text-xs leading-5 text-white/54">
        <span className="font-semibold text-white/78">{t('landing.reports.sourceLabel')} </span>
        {sample.source}
      </div>

      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {sample.metrics.map((metric) => (
          <div key={metric.label} className="report-metric-tile">
            <div className="text-[11px] uppercase tracking-[0.12em] text-white/38">
              {metric.label}
            </div>
            <div className="mt-2 text-lg font-semibold text-white">{metric.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 space-y-2">
        {sample.evidence.map((item) => (
          <div key={item.label} className="report-evidence-row">
            <span className={`report-evidence-dot report-evidence-dot-${item.tone}`} />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white">{item.label}</div>
              <div className="mt-1 text-xs leading-5 text-white/50">{item.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </article>
  )
}

function MetricLine({ label, value, pct, tone }: PreviewMetric) {
  const color =
    tone === 'emerald'
      ? 'from-emerald-300 to-teal-300'
      : tone === 'sky'
        ? 'from-sky-300 to-blue-300'
        : 'from-amber-300 to-orange-300'

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-white/52">{label}</span>
        <span className="font-semibold text-white">{value}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/8">
        <div className={`h-full rounded-full bg-gradient-to-r ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function StatusPill({ tone, label }: { tone: ReportSampleTone; label: string }) {
  const styles =
    tone === 'good'
      ? 'border-emerald-200/24 bg-emerald-300/12 text-emerald-100'
      : tone === 'warn'
        ? 'border-amber-200/24 bg-amber-300/12 text-amber-100'
        : 'border-rose-200/24 bg-rose-300/12 text-rose-100'

  return (
    <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium leading-5 ${styles}`}>
      {label}
    </span>
  )
}
