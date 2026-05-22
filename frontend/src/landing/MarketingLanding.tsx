import { useEffect, type CSSProperties } from 'react'
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Grid3X3,
  LineChart,
  LockKeyhole,
  Power,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react'
import {
  architectureSteps,
  botSignals,
  comparisonRows,
  faqs,
  heatmapCells,
  navLinks,
  painPoints,
  plans,
  productPillars,
  proofPoints,
  reportSamples,
  reportSignals,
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
  const authActionLabel = isAuthenticated ? 'Workspace' : 'Sign in'
  const handleAuthAction = isAuthenticated ? onOpenWorkspace : onSignIn

  useEffect(() => {
    if (!window.location.hash) return
    const section = document.getElementById(window.location.hash.slice(1))
    window.requestAnimationFrame(() => section?.scrollIntoView({ block: 'start' }))
  }, [])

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
            onClick={handleAuthAction}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/14 bg-white/8 px-4 text-sm font-medium text-white transition hover:border-white/28 hover:bg-white/12"
          >
            <LockKeyhole className="h-4 w-4" aria-hidden="true" />
            {authActionLabel}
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
              For Pine strategy authors and systematic traders
            </div>

            <h1 className="max-w-4xl text-5xl font-semibold leading-[1.02] text-white sm:text-6xl lg:text-7xl">
              Find robust strategy settings before a bot touches the market.
            </h1>
            <p className="mt-6 max-w-2xl text-xl leading-8 text-white/78">
              Stratix turns a promising backtest into a defensible decision: scan the
              parameter landscape, verify stable zones, launch paper/live bots only when
              the evidence is clear, and keep every bot under scheduled health checks.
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
                href="#workflow"
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                See validation flow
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
                  <div className="text-sm font-semibold text-white">Private demo outcome</div>
                  <div className="mt-1 text-xs text-white/52">Decision evidence, not just a chart</div>
                </div>
                <span className="rounded-full bg-emerald-300/14 px-3 py-1 text-xs font-medium text-emerald-100">
                  Paper-ready path
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {['Stable parameter zone', 'Exact replay', 'Bot guardrails'].map((label, index) => (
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
              <SectionLabel>Workflow</SectionLabel>
              <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
                One strategy in. A clear launch decision out.
              </h2>
              <p className="mt-5 text-lg leading-8 text-white/66">
                The public promise is simple: bring strategy logic, get evidence about
                whether it deserves more capital, more compute, or a careful paper launch.
              </p>
            </div>

            <div className="workflow-outcome-panel">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
                What a demo should prove
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {[
                  ['Robust zone', 'Stable settings survive nearby changes.'],
                  ['Fragility risk', 'Narrow peaks and weak regimes are visible.'],
                  ['Next action', 'Paper, rescan, revise, or reject.'],
                ].map(([label, text]) => (
                  <div key={label} className="workflow-outcome-item">
                    <div>{label}</div>
                    <p>{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ['01', 'Import the idea', 'Load Pine-style logic, inputs, fees, symbol, timeframe, and assumptions.'],
              ['02', 'Scan nearby settings', 'Search the parameter landscape instead of celebrating one lucky point.'],
              ['03', 'Verify the candidate', 'Replay promising zones, compare metrics, and mark fragile edges.'],
              ['04', 'Control the bot', 'Launch paper/live only with guardrails, health snapshots, rescans, and stop rules.'],
            ].map(([step, title, text]) => (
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
        <div className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 sm:px-6 lg:grid-cols-[0.82fr_1.18fr] lg:px-8">
          <div>
            <SectionLabel>Product</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              From promising backtest to evidence-backed launch decision.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              Stratix is not another charting app and not a promise of returns. It is the
              validation and operations layer between strategy code and controlled
              deployment: import, scan, verify, diagnose, launch, rescan, and stop when
              evidence degrades.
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
              Pine is the wedge. The real product is repeatable strategy evidence.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              The user experience stays straightforward, while the infrastructure does the
              heavy lifting: strategy import, normalized behavior, large scans, exact
              verification, diagnostics, bot execution, scheduled rescans, and stop
              decisions.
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
            <SectionLabel>Bots</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Launch only after validation. Keep watching after launch.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              A strategy does not become trustworthy because it is deployed. Stratix treats
              every bot as an observable object with settings, position state, orders, fills,
              logs, health snapshots, and degradation rules.
            </p>
            <div className="mt-8 space-y-4">
              {botSignals.map((item) => (
                <MiniFeature key={item.title} item={item} />
              ))}
            </div>
          </div>

          <BotOpsPreview />
        </div>
      </section>

      <section id="reports" className="marketing-section reports-showcase py-24">
        <div className="mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
            <div>
              <SectionLabel>Reports</SectionLabel>
              <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
                Reports that explain the decision, not just the curve.
              </h2>
              <p className="mt-5 text-lg leading-8 text-white/66">
                A strong strategy report should answer the questions a trader actually
                has: what worked, where it is fragile, whether the settings are stable,
                what still needs verification, and whether a bot should be allowed to run.
              </p>
            </div>

            <div className="report-source-panel">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">
                Report data sources
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {[
                  'Backtest: trades, equity curve, P&L, drawdown, risk',
                  'Optimizer: coverage, top settings, metric bands, fragile edges',
                  'Passport: readiness gates, exact checks, identity, next action',
                  'Bot health: positions, logs, rescans, policies, action history',
                ].map((item) => (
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
              <SectionLabel>Reports</SectionLabel>
              <h3 className="mt-4 text-3xl font-semibold leading-tight text-white sm:text-4xl">
                Make every decision auditable before and after launch.
              </h3>
              <p className="mt-5 text-lg leading-8 text-white/66">
                A good report should make the weak spots obvious. Stratix packages scan
                results into evidence: robustness, regimes, verification status, bot readiness,
                and the next rescan worth scheduling.
              </p>
              <p className="mt-4 text-sm leading-6 text-white/44">
                Sample numbers are illustrative, but the report types are grounded in the
                current product model. The page stays aspirational without inventing
                fantasy outputs.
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
            <SectionLabel>Comparison</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Backtest screenshot vs repeatable evidence.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/62">
              The difference is not prettier charts. It is whether a strategy has a
              repeatable chain of evidence from code to scan to verification to controlled
              runtime.
            </p>
            <div className="comparison-proof-list mt-8">
              {[
                ['Code', 'Imported strategy, compile status, strategy properties'],
                ['Scan', 'Grid size, evaluated configs, metric distributions'],
                ['Verify', 'Exact replay, parity status, drift and gate results'],
                ['Run', 'Bot link, policy, health snapshot, action history'],
              ].map(([label, text]) => (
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
                Traditional backtesting
              </div>
              <div className="px-4 py-4 sm:px-6">Stratix lifecycle platform</div>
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
              <SectionLabel>Packaging</SectionLabel>
              <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
                Start with validation. Scale compute and bots only when needed.
              </h2>
              <p className="mt-5 text-lg leading-8 text-white/62">
                Keep the first step focused: validate one strategy, understand the weak
                spots, and decide whether deeper scans, live routing, or dedicated compute
                are worth it.
              </p>
            </div>
            <a
              href="#private-demo"
              className="marketing-secondary-cta inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition"
            >
              Talk about access
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>

          <div className="pricing-benchmark-strip mt-10">
            {[
              ['First validation', 'one strategy, clear evidence package'],
              ['Solo research', 'deep scans + exact verify + 5 bots'],
              ['Team desk', 'shared reports + 25 managed bots'],
              ['Private compute', 'dedicated hosts + custom integrations'],
            ].map(([label, text]) => (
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

      <section id="private-demo" className="marketing-section demo-band py-24">
        <div className="mx-auto grid w-full max-w-7xl items-start gap-12 px-5 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
          <div>
            <SectionLabel>Private demo</SectionLabel>
            <h2 className="mt-4 text-4xl font-semibold leading-tight text-white sm:text-5xl">
              Bring one strategy. Leave with a validation path.
            </h2>
            <p className="mt-5 text-lg leading-8 text-white/66">
              The best next step is practical: choose one Pine-style strategy, inspect the
              weak spots, review the evidence package, and decide what would make it safe
              enough for a paper bot.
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
                onClick={onOpenWorkspace}
                className="marketing-secondary-cta inline-flex min-h-12 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition"
              >
                Open workspace
                <LockKeyhole className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="demo-flow-grid mt-10">
              {[
                ['01', 'Import a strategy', 'Pine-style code, inputs, properties, compile state.'],
                ['02', 'Generate evidence', 'Backtest report, optimizer diagnostics, health windows.'],
                ['03', 'Promote carefully', 'Passport gates, paper bot, policy, rescan schedule.'],
              ].map(([step, title, text]) => (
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
              Stratix is an independent strategy research, validation, and bot operations
              platform. References to third-party strategy languages or platforms are
              descriptive only. Stratix is not affiliated with, endorsed by, or sponsored
              by TradingView.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#050d10] px-5 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 text-sm text-white/52 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <LineChart className="h-4 w-4 text-emerald-200" aria-hidden="true" />
            <span className="font-medium text-white">Stratix</span>
            <span>Strategy validation and bot platform</span>
          </div>
          <div>Pine-style first. Scan, verify, run, rescan.</div>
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
        <StatusPill tone="good" label="Ready for paper" />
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

function BotOpsPreview() {
  return (
    <div className="validation-preview overflow-hidden p-5 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-white">Bot operations console</div>
          <div className="mt-1 text-sm text-white/52">Validated SMA regime candidate</div>
        </div>
        <StatusPill tone="good" label="Paper bot active" />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {[
          ['PnL', '+3.8%', 'Since last exact verify'],
          ['Position', 'Long 0.42x', 'BTCUSDT 1h'],
          ['Health', '82/100', 'Stable, watch regime'],
        ].map(([label, value, subcopy]) => (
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
            <span>Scheduled control loop</span>
            <span>Every 6h</span>
          </div>
          <div className="mt-4 space-y-3">
            {[
              { label: 'Exact pre-start', value: 'Passed', pct: 100, tone: 'emerald' as const },
              { label: 'Fresh data rescan', value: 'Queued', pct: 58, tone: 'amber' as const },
              { label: 'Regime fit', value: 'Acceptable', pct: 74, tone: 'sky' as const },
              { label: 'Auto-stop threshold', value: 'Armed', pct: 86, tone: 'emerald' as const },
            ].map((item) => (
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
          <div className="text-xs font-semibold uppercase text-white/44">Execution log</div>
          <div className="mt-4 space-y-3 font-mono text-xs text-white/62">
            {[
              '12:00 health snapshot stored',
              '12:01 regime confidence 0.78',
              '12:03 limit order filled: +0.42x',
              '12:05 degradation penalty unchanged',
              '12:06 next exact verify scheduled',
            ].map((line) => (
              <div key={line} className="flex gap-3 rounded-md bg-black/16 px-3 py-2">
                <span className="text-emerald-200">ok</span>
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
        <span className="font-semibold text-white/78">Source: </span>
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
