import type { CSSProperties } from 'react'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Database,
  FileCheck2,
  Gauge,
  GitBranch,
  Grid3X3,
  Layers3,
  LineChart,
  LockKeyhole,
  Radar,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react'
import './MarketingLanding.css'

type MarketingLandingProps = {
  onOpenAuth: () => void
}

type IconCard = {
  icon: LucideIcon
  title: string
  copy: string
}

const navLinks = [
  { label: 'Product', href: '#product' },
  { label: 'Engine', href: '#engine' },
  { label: 'Reports', href: '#reports' },
  { label: 'Plans', href: '#plans' },
]

const proofPoints = [
  { value: 'Pine-style', label: 'first strategy format' },
  { value: 'IR runtime', label: 'built for more frontends' },
  { value: 'CPU/GPU', label: 'large scan architecture' },
]

const painPoints: IconCard[] = [
  {
    icon: Target,
    title: 'One perfect setting is not evidence',
    copy: 'A single equity curve can hide a narrow lucky parameter set. Stratix looks across the landscape around it.',
  },
  {
    icon: Radar,
    title: 'Regime shifts break fragile ideas',
    copy: 'See how strategy logic behaves across windows, markets, volatility states, and out-of-sample slices.',
  },
  {
    icon: FileCheck2,
    title: 'Research needs repeatable proof',
    copy: 'Turn scans into structured reports that explain what held up, what failed, and where to dig next.',
  },
]

const productPillars: IconCard[] = [
  {
    icon: ScanSearch,
    title: 'Massive parameter scans',
    copy: 'Explore ranges, constraints, and nearby settings instead of manually chasing one best backtest.',
  },
  {
    icon: Grid3X3,
    title: 'Robustness maps',
    copy: 'Spot stable zones, cliffs, dead regions, and sensitivity patterns before committing more research time.',
  },
  {
    icon: Activity,
    title: 'Regime diagnostics',
    copy: 'Separate ideas that survive changing conditions from ideas that only worked in one market window.',
  },
  {
    icon: ShieldCheck,
    title: 'Anti-overfitting reports',
    copy: 'Summarize fragility, parameter dependence, verification status, and next-step risk in one exportable view.',
  },
]

const architectureSteps = [
  { icon: Layers3, title: 'Strategy frontend', text: 'Start with Pine-style logic and inputs.' },
  { icon: GitBranch, title: 'Internal IR', text: 'Normalize behavior into a shared execution layer.' },
  { icon: Cpu, title: 'Scan runtime', text: 'Run large parameter grids through optimized CPU/GPU paths.' },
  { icon: Gauge, title: 'Exact validation', text: 'Re-check promising candidates with stricter execution.' },
  { icon: BarChart3, title: 'Research report', text: 'Export robustness, regimes, and fragility evidence.' },
]

const comparisonRows = [
  ['One parameter set', 'Full parameter landscape'],
  ['Best-looking curve', 'Robustness zones and cliffs'],
  ['Manual iteration', 'Large-scale scan workflow'],
  ['Hard to detect overfitting', 'Fragility and sensitivity signals'],
  ['Screenshot result', 'Repeatable validation report'],
]

const reportSignals: IconCard[] = [
  {
    icon: TrendingUp,
    title: 'Robust zones',
    copy: 'Find parameter regions that stay usable when neighboring values change.',
  },
  {
    icon: Database,
    title: 'Window evidence',
    copy: 'Compare in-sample, out-of-sample, and regime slices without losing the research trail.',
  },
  {
    icon: Zap,
    title: 'Compute focus',
    copy: 'Spend acceleration on the candidates and surfaces that deserve deeper validation.',
  },
]

const plans = [
  {
    name: 'Starter',
    fit: 'Validate individual strategy ideas',
    features: ['Basic scan budget', 'Parameter maps', 'Exportable summary'],
  },
  {
    name: 'Pro',
    fit: 'Serious solo traders and authors',
    features: ['Larger scans', 'Walk-forward checks', 'Regime diagnostics'],
  },
  {
    name: 'Team',
    fit: 'Small research groups',
    features: ['Shared workspaces', 'Strategy libraries', 'Team reports'],
  },
  {
    name: 'Private Research',
    fit: 'Advanced private setups',
    features: ['Dedicated compute', 'Custom data', 'Priority integrations'],
  },
]

const faqs = [
  {
    question: 'Is Stratix only for Pine-style strategies?',
    answer:
      'Pine-style logic is the first practical frontend. The product category is broader: a validation engine built around an internal runtime, scan pipeline, verification, and reports.',
  },
  {
    question: 'Is this a signal service?',
    answer:
      'No. Traders bring their own logic. Stratix helps test whether the idea is robust enough to deserve more trust and research.',
  },
  {
    question: 'Does Stratix replace charting tools?',
    answer:
      'No. Stratix focuses on validation, parameter landscapes, diagnostics, and research evidence. It is designed as the layer before execution decisions.',
  },
]

const heatmapCells = Array.from({ length: 126 }, (_, index) => {
  const row = Math.floor(index / 14)
  const col = index % 14
  const ridge = Math.exp(-((row - 4.4) ** 2) / 8) * Math.exp(-((col - 8.5) ** 2) / 16)
  const basin = Math.exp(-((row - 7.2) ** 2) / 10) * Math.exp(-((col - 4.2) ** 2) / 10)
  const texture = ((row * 13 + col * 7) % 11) / 42
  const score = Math.min(1, Math.max(0.14, ridge * 0.82 + basin * 0.5 + texture))
  const color =
    score > 0.66
      ? `rgba(80, 232, 181, ${0.35 + score * 0.55})`
      : score > 0.4
        ? `rgba(70, 151, 240, ${0.28 + score * 0.5})`
        : `rgba(255, 186, 82, ${0.14 + score * 0.32})`
  return { color, score }
})

function MarketingLanding({ onOpenAuth }: MarketingLandingProps) {
  return (
    <main className="marketing-shell">
      <header className="marketing-nav sticky top-0 z-50 border-b border-white/10">
        <div className="mx-auto flex min-h-[72px] w-full max-w-7xl items-center justify-between gap-6 px-5 sm:px-6 lg:px-8">
          <a href="#top" className="flex items-center gap-3 text-white" aria-label="Stratix home">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-300/30 bg-emerald-300/10">
              <LineChart className="h-5 w-5 text-emerald-200" aria-hidden="true" />
            </span>
            <span className="text-lg font-semibold">Stratix</span>
          </a>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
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

          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/14 bg-white/8 px-4 text-sm font-medium text-white transition hover:border-white/28 hover:bg-white/12"
          >
            <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            Sign in
          </button>
        </div>
      </header>

      <section id="top" className="marketing-hero flex items-center">
        <div className="marketing-hero-media" aria-hidden="true">
          <img src="/assets/stratix-validation-hero.png" alt="" />
        </div>
        <div className="marketing-hero-shade" aria-hidden="true" />

        <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 pb-8 pt-16 sm:px-6 sm:pb-10 sm:pt-20 lg:grid-cols-[minmax(0,0.92fr)_minmax(320px,0.58fr)] lg:px-8">
          <div className="max-w-3xl self-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200/24 bg-emerald-300/10 px-3 py-1 text-sm font-medium text-emerald-100">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Starting with Pine-style strategies
            </div>

            <h1 className="max-w-4xl text-5xl font-semibold leading-[1.02] text-white sm:text-6xl lg:text-7xl">
              Strategy validation engine
            </h1>
            <p className="mt-6 max-w-2xl text-xl leading-8 text-white/78">
              Stop trusting one optimized backtest. Stratix scans the whole parameter
              landscape, finds robust zones, diagnoses fragile regimes, and turns strategy
              logic into research evidence.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <a
                href="#private-demo"
                className="marketing-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                Request private demo
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="#reports"
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                View example report
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
              </a>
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

          <div className="hidden self-end lg:block">
            <div className="marketing-card-soft p-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                  <div className="text-sm font-semibold text-white">Validation queue</div>
                  <div className="mt-1 text-xs text-white/52">Robustness scan in progress</div>
                </div>
                <span className="rounded-full bg-emerald-300/14 px-3 py-1 text-xs font-medium text-emerald-100">
                  82% verified
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {['Regime windows', 'Parameter surface', 'Exact replay'].map((label, index) => (
                  <div key={label} className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-emerald-100">
                      {index === 0 ? (
                        <Activity className="h-4 w-4" aria-hidden="true" />
                      ) : index === 1 ? (
                        <Grid3X3 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="h-4 w-4" aria-hidden="true" />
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

      <section id="product" className="marketing-section py-24">
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:px-8">
          <div>
            <SectionLabel>Product</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              From attractive backtest to validated research case.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              Stratix is not another charting app and not a promise of returns. It is a
              validation layer for strategy logic: import, scan, verify, diagnose, and
              export a report you can challenge later.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              {productPillars.map((item) => (
                <MiniFeature key={item.title} item={item} />
              ))}
            </div>
          </div>

          <ValidationPreview />
        </div>
      </section>

      <section id="engine" className="marketing-section marketing-band py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <SectionLabel>Engine</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Pine is the wedge. Validation infrastructure is the company.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              The public story stays independent: strategy-language frontends compile into a
              shared runtime, then flow through scans, exact verification, diagnostics, and
              reports.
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

      <section id="reports" className="marketing-section py-24">
        <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <div className="validation-preview overflow-hidden p-5 sm:p-6">
            <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="text-sm font-semibold text-white">Example validation report</div>
                <div className="mt-1 text-sm text-white/52">SMA crossover robustness scan</div>
              </div>
              <div className="flex gap-2">
                <StatusPill tone="good" label="Stable zone found" />
                <StatusPill tone="warn" label="2 fragile edges" />
              </div>
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
              <div>
                <div className="report-grid rounded-lg border border-white/10 bg-black/18 p-4">
                  <div className="heatmap-grid">
                    {heatmapCells.map((cell, index) => (
                      <div
                        key={index}
                        className="heatmap-cell"
                        style={{ background: cell.color } as CSSProperties}
                      />
                    ))}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-3">
                  {[
                    ['Robustness', '74%'],
                    ['Sensitivity', 'Low'],
                    ['Replay drift', '0.3%'],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-white/10 bg-white/5 p-3">
                      <div className="text-xs text-white/48">{label}</div>
                      <div className="mt-1 text-lg font-semibold text-white">{value}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {[
                  ['In-sample', 'Useful but parameter-sensitive', 'warn'],
                  ['Out-of-sample', 'Neighboring values remain profitable', 'good'],
                  ['Volatility regime', 'Avoid high-volatility edge window', 'bad'],
                  ['Exact replay', 'Promising candidates verified', 'good'],
                ].map(([title, text, tone]) => (
                  <ReportRow key={title} title={title} text={text} tone={tone} />
                ))}
              </div>
            </div>
          </div>

          <div>
            <SectionLabel>Reports</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Make research easier to trust, repeat, and explain.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              A good report should make the weak spots obvious. Stratix packages scan
              results into evidence: robustness, regimes, verification status, and the next
              test worth running.
            </p>
            <div className="mt-8 space-y-4">
              {reportSignals.map((item) => (
                <MiniFeature key={item.title} item={item} />
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="marketing-section marketing-band py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <SectionLabel>Comparison</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Traditional backtesting vs validation engine.
            </h2>
          </div>

          <div className="mt-10 overflow-hidden rounded-lg border border-white/12">
            <div className="grid grid-cols-2 bg-white/7 text-sm font-semibold text-white">
              <div className="border-r border-white/10 px-4 py-4 sm:px-6">
                Traditional backtesting
              </div>
              <div className="px-4 py-4 sm:px-6">Stratix validation engine</div>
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

      <section id="plans" className="marketing-section py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-3xl">
              <SectionLabel>Packaging</SectionLabel>
              <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
                Built for serious strategy research, from solo work to private compute.
              </h2>
            </div>
            <a
              href="#private-demo"
              className="marketing-secondary-cta inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition"
            >
              Talk about access
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {plans.map((plan) => (
              <div key={plan.name} className="marketing-card flex h-full flex-col p-5">
                <h3 className="text-xl font-semibold text-white">{plan.name}</h3>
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

      <section id="private-demo" className="marketing-section bg-[#081112] py-24">
        <div className="mx-auto grid w-full max-w-7xl items-start gap-12 px-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <SectionLabel>Private demo</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Validate before you trust what looks profitable.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              Stratix is strongest when it stays honest: no affiliation claims, no copied
              platform identity, no promised returns. Just infrastructure for traders who
              want clearer evidence.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <a
                href="mailto:hello@stratix.dev?subject=Stratix private demo request"
                className="marketing-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                Request private demo
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={onOpenAuth}
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                Open workspace
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </button>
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
              Stratix is an independent research and validation platform. References to
              third-party strategy languages or platforms are descriptive only. Stratix is
              not affiliated with, endorsed by, or sponsored by TradingView.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#050d10] px-5 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 text-sm text-white/52 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <LineChart className="h-4 w-4 text-emerald-200" aria-hidden="true" />
            <span className="font-medium text-white">Stratix</span>
            <span>Strategy validation engine</span>
          </div>
          <div>Pine-style first. Multi-format by design.</div>
        </div>
      </footer>
    </main>
  )
}

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/22 bg-emerald-300/9 px-3 py-1 text-sm font-semibold text-emerald-100">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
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

function MiniFeature({ item }: { item: IconCard }) {
  return (
    <div className="flex gap-4 rounded-lg border border-white/10 bg-white/[0.035] p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-300/12 text-emerald-100">
        <item.icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-base font-semibold text-white">{item.title}</h3>
        <p className="mt-2 text-sm leading-6 text-white/60">{item.copy}</p>
      </div>
    </div>
  )
}

function ValidationPreview() {
  return (
    <div className="validation-preview p-4 sm:p-5">
      <div className="flex items-center justify-between border-b border-white/10 pb-4">
        <div>
          <div className="text-sm font-semibold text-white">Robustness landscape</div>
          <div className="mt-1 text-xs text-white/48">EMA / ATR regime scan</div>
        </div>
        <StatusPill tone="good" label="Research grade" />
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
          <MetricLine label="Robustness zone" value="Wide" pct={86} tone="emerald" />
          <MetricLine label="Parameter cliffs" value="Low" pct={32} tone="sky" />
          <MetricLine label="Overfit pressure" value="Moderate" pct={48} tone="amber" />
          <MetricLine label="Replay parity" value="Verified" pct={92} tone="emerald" />
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          ['18.4M', 'candidate evaluations'],
          ['41', 'market windows'],
          ['7', 'fragility warnings'],
        ].map(([value, label]) => (
          <div key={label} className="rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="text-xl font-semibold text-white">{value}</div>
            <div className="mt-1 text-xs text-white/48">{label}</div>
          </div>
        ))}
      </div>
    </div>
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

function StatusPill({ tone, label }: { tone: 'good' | 'warn'; label: string }) {
  const styles =
    tone === 'good'
      ? 'border-emerald-200/24 bg-emerald-300/12 text-emerald-100'
      : 'border-amber-200/24 bg-amber-300/12 text-amber-100'

  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${styles}`}>
      {label}
    </span>
  )
}

function ReportRow({ title, text, tone }: { title: string; text: string; tone: string }) {
  const icon =
    tone === 'good' ? (
      <CheckCircle2 className="h-4 w-4 text-emerald-200" aria-hidden="true" />
    ) : tone === 'warn' ? (
      <Radar className="h-4 w-4 text-amber-200" aria-hidden="true" />
    ) : (
      <XCircle className="h-4 w-4 text-rose-200" aria-hidden="true" />
    )

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-white">
        {icon}
        {title}
      </div>
      <p className="mt-2 text-sm leading-6 text-white/58">{text}</p>
    </div>
  )
}

export default MarketingLanding
