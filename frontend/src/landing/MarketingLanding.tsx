import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Globe2,
  Grid3X3,
  LineChart,
  LockKeyhole,
  Power,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react'
import { useI18n, type AppLanguage } from '../i18n'
import {
  buildMarketingLandingContent,
  heatmapCells,
  type IconCard,
  type ReportSample,
  type ReportSampleTone,
} from './MarketingLanding.content'
import './MarketingLanding.css'

type MarketingLandingProps = {
  isAuthenticated: boolean
  onOpenWorkspace: () => void
  onSignIn: () => void
}

function MarketingLanding({ isAuthenticated, onOpenWorkspace, onSignIn }: MarketingLandingProps) {
  const { language, languages, setLanguage, t } = useI18n()
  const content = useMemo(() => buildMarketingLandingContent(t), [t])
  const heroTitle = t('landing.hero.title')
  const heroTitleLines = useMemo(() => splitHeroTitle(heroTitle), [heroTitle])
  const authActionLabel = isAuthenticated ? t('landing.nav.workspace') : t('landing.nav.signIn')
  const handleAuthAction = isAuthenticated ? onOpenWorkspace : onSignIn
  const {
    architectureSteps,
    botOpsPreview,
    botSignals,
    comparisonProofRows,
    comparisonRows,
    demoFlowSteps,
    demoProgress,
    faqs,
    navLinks,
    painPoints,
    plans,
    pricingBenchmarks,
    productEvidenceRows,
    productPillars,
    proofPoints,
    reportSamples,
    reportSignals,
    reportSourceRows,
    validationPreview,
    workflowOutcomes,
    workflowSteps,
  } = content

  useEffect(() => {
    if (!window.location.hash) return
    const section = document.getElementById(window.location.hash.slice(1))
    window.requestAnimationFrame(() => section?.scrollIntoView({ block: 'start' }))
  }, [])

  return (
    <main className="marketing-shell">
      <header className="marketing-nav sticky top-0 z-50 border-b border-white/10">
        <div className="mx-auto flex min-h-[72px] w-full max-w-7xl items-center justify-between gap-6 px-5 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-3 text-white" aria-label={t('landing.nav.home')}>
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-300/30 bg-emerald-300/10">
              <LineChart className="h-5 w-5 text-emerald-200" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold">Stratix</span>
          </a>

          <nav className="hidden items-center gap-1 md:flex" aria-label={t('landing.nav.primary')}>
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg px-3 py-2 text-sm text-white/70 transition hover:bg-white/7 hover:text-white"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher
              language={language}
              languages={languages}
              label={t('landing.nav.language')}
              onChange={setLanguage}
            />
            <button
              type="button"
              onClick={handleAuthAction}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/14 bg-white/8 px-4 text-sm font-medium text-white transition hover:border-white/28 hover:bg-white/12"
            >
              <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              {authActionLabel}
            </button>
          </div>
        </div>
      </header>

      <section id="top" className="marketing-hero flex items-center">
        <div className="marketing-hero-media" aria-hidden="true">
          <img src="/assets/stratix-validation-hero.png" alt="" />
        </div>
        <div className="marketing-hero-shade" aria-hidden="true" />

        <div className="marketing-hero-inner mx-auto grid w-full max-w-7xl gap-10 px-5 sm:px-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(280px,0.48fr)] lg:px-8">
          <div className="marketing-hero-copy-column self-center">
            <div className="marketing-hero-data-field" aria-hidden="true">
              <span className="marketing-hero-data-mesh" />
              <span className="marketing-hero-data-trace" />
              <span className="marketing-hero-data-scan" />
              <span className="marketing-hero-data-bar marketing-hero-data-bar-a" />
              <span className="marketing-hero-data-bar marketing-hero-data-bar-b" />
              <span className="marketing-hero-data-bar marketing-hero-data-bar-c" />
            </div>
            <div className="marketing-hero-kicker mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200/24 bg-emerald-300/10 px-3 py-1 text-sm font-medium text-emerald-100">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t('landing.hero.kicker')}
            </div>

            <h1 className="marketing-hero-title font-semibold text-white" aria-label={heroTitle}>
              {heroTitleLines.map((line) => (
                <span key={line} className="marketing-hero-title-line" aria-hidden="true">
                  {line}
                </span>
              ))}
            </h1>
            <p className="marketing-hero-copy mt-6 text-white/78">
              {t('landing.hero.copy')}
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#workflow"
                className="marketing-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                {t('landing.cta.validationFlow')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={handleAuthAction}
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                {t('landing.cta.openWorkspace')}
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-10 hidden max-w-2xl grid-cols-1 gap-3 sm:grid sm:grid-cols-3">
              {proofPoints.map((point) => (
                <div key={point.label} className="border-l border-emerald-200/22 pl-4">
                  <div className="text-base font-semibold text-white">{point.value}</div>
                  <div className="mt-1 text-sm text-white/58">{point.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="marketing-hero-outcome hidden lg:block">
            <div className="marketing-card-soft p-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <div className="text-sm font-semibold text-white">{t('landing.hero.demoOutcomeTitle')}</div>
                  <div className="mt-1 text-xs text-white/52">{t('landing.hero.demoOutcomeCopy')}</div>
                </div>
                <span className="rounded-full bg-emerald-300/14 px-3 py-1 text-xs font-medium text-emerald-100">
                  {t('landing.hero.demoOutcomePill')}
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {demoProgress.map((label, index) => (
                  <div key={label} className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-emerald-100">
                      {index === 0 ? (
                        <Grid3X3 className="h-4 w-4" aria-hidden="true" />
                      ) : index === 1 ? (
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Power className="h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-white/82">{label}</span>
                        <span className="text-white/44">{64 + index * 13}%</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-300 via-sky-300 to-amber-300"
                          style={{ width: `${64 + index * 13}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="marketing-section bg-[#081112] py-16">
        <div className="mx-auto grid w-full max-w-7xl gap-5 px-5 sm:px-6 md:grid-cols-3 lg:px-8">
          {painPoints.map((item) => (
            <FeatureCard key={item.title} item={item} />
          ))}
        </div>
      </section>

      <section id="workflow" className="marketing-section workflow-band py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.82fr_1.18fr] lg:items-end">
            <div>
              <SectionLabel>{t('landing.section.workflow')}</SectionLabel>
              <h2 className="marketing-section-title mt-4 font-semibold text-white">
                {t('landing.workflow.title')}
              </h2>
              <p className="marketing-section-copy mt-5 text-white/66">
                {t('landing.workflow.copy')}
              </p>
            </div>

            <div className="workflow-outcome-panel">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
                {t('landing.workflow.outcomeTitle')}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {workflowOutcomes.map(([label, text]) => (
                  <div key={label} className="workflow-outcome-item">
                    <div>{label}</div>
                    <p>{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {workflowSteps.map(([step, title, text]) => (
              <div key={step} className="workflow-step-card">
                <span>{step}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="product" className="marketing-section py-24">
        <div className="product-showcase mx-auto grid w-full max-w-7xl gap-10 px-5 sm:px-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(520px,1fr)] lg:px-8">
          <div className="product-copy-panel">
            <SectionLabel>{t('landing.section.product')}</SectionLabel>
            <h2 className="marketing-section-title mt-4 font-semibold text-white">
              {t('landing.product.title')}
            </h2>
            <p className="marketing-section-copy mt-5 text-white/66">
              {t('landing.product.copy')}
            </p>

            <div className="product-feature-grid mt-8">
              {productPillars.slice(0, 4).map((item) => (
                <MiniFeature key={item.title} item={item} variant="compact" />
              ))}
            </div>

            {productPillars[4] ? (
              <MiniFeature item={productPillars[4]} variant="highlight" />
            ) : null}
          </div>

          <div className="product-visual-stack">
            <ValidationPreview preview={validationPreview} />
            <ProductEvidencePanel rows={productEvidenceRows} />
          </div>
        </div>
      </section>

      <section id="engine" className="marketing-section marketing-band py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <SectionLabel>{t('landing.section.engine')}</SectionLabel>
            <h2 className="marketing-section-title mt-4 font-semibold text-white">
              {t('landing.engine.title')}
            </h2>
            <p className="marketing-section-copy mt-5 text-white/66">
              {t('landing.engine.copy')}
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-5">
            {architectureSteps.map((step, index) => (
              <div key={step.title} className="relative">
                {index > 0 && (
                  <div
                    className="architecture-rail absolute -left-4 top-10 hidden w-8 lg:block"
                    aria-hidden="true"
                  />
                )}
                <div className="marketing-card h-full p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-300/12 text-emerald-100">
                    <step.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 text-lg font-semibold text-white">{step.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-white/62">{step.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="bots" className="marketing-section bot-ops-band py-24">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <SectionLabel>{t('landing.section.bots')}</SectionLabel>
            <h2 className="marketing-section-title mt-4 font-semibold text-white">
              {t('landing.bots.title')}
            </h2>
            <p className="marketing-section-copy mt-5 text-white/66">
              {t('landing.bots.copy')}
            </p>
            <div className="mt-8 space-y-4">
              {botSignals.map((item) => (
                <MiniFeature key={item.title} item={item} />
              ))}
            </div>
          </div>

          <BotOpsPreview preview={botOpsPreview} />
        </div>
      </section>

      <section id="reports" className="marketing-section reports-showcase py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div>
              <SectionLabel>{t('landing.section.reports')}</SectionLabel>
              <h2 className="marketing-section-title mt-4 font-semibold text-white">
                {t('landing.reports.title')}
              </h2>
              <p className="marketing-section-copy mt-5 text-white/66">
                {t('landing.reports.copy')}
              </p>
            </div>

            <div className="report-source-panel">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
                {t('landing.reports.sourceTitle')}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {reportSourceRows.map((item) => (
                  <div key={item} className="report-source-row">
                    <CheckCircle2 className="h-4 w-4 text-emerald-200" aria-hidden="true" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            {reportSamples.map((sample) => (
              <ReportSampleCard key={sample.title} sample={sample} />
            ))}
          </div>

          <div className="mt-12 grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <SectionLabel>{t('landing.section.reports')}</SectionLabel>
              <h3 className="marketing-section-subtitle mt-4 font-semibold text-white">
                {t('landing.reports.auditTitle')}
              </h3>
              <p className="marketing-section-copy mt-5 text-white/66">
                {t('landing.reports.auditCopy')}
              </p>
              <p className="mt-4 text-sm leading-6 text-white/44">
                {t('landing.reports.auditNote')}
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              {reportSignals.map((item) => (
                <MiniFeature key={item.title} item={item} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="marketing-section marketing-band comparison-band py-24">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-5 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:px-8">
          <div>
            <SectionLabel>{t('landing.section.comparison')}</SectionLabel>
            <h2 className="marketing-section-title mt-4 font-semibold text-white">
              {t('landing.comparison.title')}
            </h2>
            <p className="marketing-section-copy mt-5 text-white/62">
              {t('landing.comparison.copy')}
            </p>
            <div className="comparison-proof-list mt-8">
              {comparisonProofRows.map(([label, text]) => (
                <div key={label} className="comparison-proof-row">
                  <span>{label}</span>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-lg border border-white/12">
            <div className="grid grid-cols-2 bg-white/7 text-sm font-semibold text-white">
              <div className="border-r border-white/10 px-4 py-4 sm:px-6">
                {t('landing.comparison.header.traditional')}
              </div>
              <div className="px-4 py-4 sm:px-6">{t('landing.comparison.header.stratix')}</div>
            </div>
            {comparisonRows.map(([classic, stratix]) => (
              <div key={classic} className="grid grid-cols-2 border-t border-white/10">
                <div className="flex items-center gap-3 border-r border-white/10 px-4 py-4 text-sm text-white/58 sm:px-6">
                  <XCircle className="h-4 w-4 shrink-0 text-rose-200/80" aria-hidden="true" />
                  {classic}
                </div>
                <div className="flex items-center gap-3 px-4 py-4 text-sm text-white/82 sm:px-6">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />
                  {stratix}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="plans" className="marketing-section pricing-band py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <SectionLabel>{t('landing.section.packaging')}</SectionLabel>
              <h2 className="marketing-section-title mt-4 font-semibold text-white">
                {t('landing.plans.title')}
              </h2>
              <p className="marketing-section-copy mt-5 text-white/62">
                {t('landing.plans.copy')}
              </p>
            </div>
            <a
              href="#start"
              className="marketing-secondary-cta inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition"
            >
              {t('landing.plans.cta')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="pricing-benchmark-strip mt-10">
            {pricingBenchmarks.map(([label, text]) => (
              <div key={label} className="pricing-benchmark-item">
                <div className="text-sm font-semibold text-white">{label}</div>
                <div className="mt-1 text-xs leading-5 text-white/50">{text}</div>
              </div>
            ))}
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan) => (
              <div key={plan.name} className="marketing-card plan-card flex h-full flex-col p-5">
                <h3 className="text-xl font-semibold text-white">{plan.name}</h3>
                <div className="mt-5 flex items-end gap-1">
                  <span className="text-3xl font-semibold text-white">{plan.price}</span>
                  <span className="pb-1 text-sm font-medium text-white/48">{plan.cadence}</span>
                </div>
                <p className="mt-3 text-sm leading-6 text-white/58">{plan.fit}</p>
                <div className="mt-6 space-y-3">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-center gap-3 text-sm text-white/72">
                      <CheckCircle2 className="h-4 w-4 text-emerald-200" aria-hidden="true" />
                      {feature}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="start" className="marketing-section demo-band py-24">
        <div className="mx-auto grid w-full max-w-7xl items-start gap-12 px-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <SectionLabel>{t('landing.section.start')}</SectionLabel>
            <h2 className="marketing-section-title mt-4 font-semibold text-white">
              {t('landing.demo.title')}
            </h2>
            <p className="marketing-section-copy mt-5 text-white/66">
              {t('landing.demo.copy')}
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleAuthAction}
                className="marketing-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                {t('landing.cta.openWorkspace')}
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </button>
              <a
                href="#workflow"
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                {t('landing.cta.validationFlow')}
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <div className="demo-flow-grid mt-10">
              {demoFlowSteps.map(([step, title, text]) => (
                <div key={step} className="demo-flow-step">
                  <span>{step}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4">
            {faqs.map((faq) => (
              <div key={faq.question} className="marketing-card p-5">
                <h3 className="text-lg font-semibold text-white">{faq.question}</h3>
                <p className="mt-3 text-sm leading-6 text-white/62">{faq.answer}</p>
              </div>
            ))}
            <p className="text-xs leading-6 text-white/42">
              {t('landing.disclaimer')}
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#050d10] px-5 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 text-sm text-white/52 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <LineChart className="h-4 w-4 text-emerald-200" aria-hidden="true" />
            <span className="font-medium text-white">Stratix</span>
            <span>{t('landing.footer.description')}</span>
          </div>
          <div>{t('landing.footer.slogan')}</div>
        </div>
      </footer>
    </main>
  )
}

function splitHeroTitle(title: string) {
  const words = title.trim().split(/\s+/)
  if (words.length < 8) return [title]
  return [
    words.slice(0, 2).join(' '),
    words.slice(2, 4).join(' '),
    words.slice(4, 7).join(' '),
    words.slice(7).join(' '),
  ]
}

type PreviewMetric = {
  label: string
  value: string
  pct: number
  tone: 'emerald' | 'sky' | 'amber'
}

type ValidationPreviewContent = {
  title: string
  subtitle: string
  status: string
  metrics: PreviewMetric[]
  stats: string[][]
}

type BotOpsPreviewContent = {
  title: string
  subtitle: string
  status: string
  metricCards: string[][]
  controlLoopLabel: string
  controlLoopCadence: string
  controlMetrics: PreviewMetric[]
  logTitle: string
  logStatus: string
  logLines: string[]
}

function LanguageSwitcher({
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

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="marketing-section-label">
      <span className="marketing-section-label-line" aria-hidden="true" />
      {children}
    </div>
  )
}

function FeatureCard({ item }: { item: IconCard }) {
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

function MiniFeature({ item, variant = 'default' }: { item: IconCard; variant?: 'default' | 'compact' | 'highlight' }) {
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

function ValidationPreview({ preview }: { preview: ValidationPreviewContent }) {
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

function ProductEvidencePanel({ rows }: { rows: string[][] }) {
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

function BotOpsPreview({ preview }: { preview: BotOpsPreviewContent }) {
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

function ReportSampleCard({ sample }: { sample: ReportSample }) {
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

function MetricLine({
  label,
  value,
  pct,
  tone,
}: {
  label: string
  value: string
  pct: number
  tone: 'emerald' | 'sky' | 'amber'
}) {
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

export default MarketingLanding
