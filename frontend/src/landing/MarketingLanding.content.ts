import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  ClipboardCheck,
  Cpu,
  Database,
  FileCheck2,
  Gauge,
  GitBranch,
  Grid3X3,
  Layers3,
  Radar,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Target,
  TrendingUp,
} from 'lucide-react'
import type { TranslationKey } from '../i18n'

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string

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

export const buildMarketingLandingContent = (t: Translate) => ({
  navLinks: [
    { label: t('landing.nav.workflow'), href: '#workflow' },
    { label: t('landing.nav.product'), href: '#product' },
    { label: t('landing.nav.bots'), href: '#bots' },
    { label: t('landing.nav.reports'), href: '#reports' },
    { label: t('landing.nav.plans'), href: '#plans' },
  ],
  proofPoints: [
    { value: t('landing.proof.pine.value'), label: t('landing.proof.pine.label') },
    { value: t('landing.proof.goNoGo.value'), label: t('landing.proof.goNoGo.label') },
    { value: t('landing.proof.rescan.value'), label: t('landing.proof.rescan.label') },
  ],
  demoProgress: [
    t('landing.hero.demoProgress.stableZone'),
    t('landing.hero.demoProgress.exactReplay'),
    t('landing.hero.demoProgress.guardrails'),
  ],
  painPoints: [
    {
      icon: Target,
      title: t('landing.pain.oneSetting.title'),
      copy: t('landing.pain.oneSetting.copy'),
    },
    {
      icon: Radar,
      title: t('landing.pain.regimes.title'),
      copy: t('landing.pain.regimes.copy'),
    },
    {
      icon: FileCheck2,
      title: t('landing.pain.liveDrift.title'),
      copy: t('landing.pain.liveDrift.copy'),
    },
  ] satisfies IconCard[],
  productPillars: [
    {
      icon: ScanSearch,
      title: t('landing.product.pillar.scans.title'),
      copy: t('landing.product.pillar.scans.copy'),
    },
    {
      icon: Grid3X3,
      title: t('landing.product.pillar.maps.title'),
      copy: t('landing.product.pillar.maps.copy'),
    },
    {
      icon: Activity,
      title: t('landing.product.pillar.regimes.title'),
      copy: t('landing.product.pillar.regimes.copy'),
    },
    {
      icon: Bot,
      title: t('landing.product.pillar.bots.title'),
      copy: t('landing.product.pillar.bots.copy'),
    },
    {
      icon: RefreshCw,
      title: t('landing.product.pillar.rescans.title'),
      copy: t('landing.product.pillar.rescans.copy'),
    },
  ] satisfies IconCard[],
  productEvidenceRows: [
    [
      t('landing.product.evidence.import.label'),
      t('landing.product.evidence.import.title'),
      t('landing.product.evidence.import.text'),
    ],
    [
      t('landing.product.evidence.backtest.label'),
      t('landing.product.evidence.backtest.title'),
      t('landing.product.evidence.backtest.text'),
    ],
    [
      t('landing.product.evidence.scan.label'),
      t('landing.product.evidence.scan.title'),
      t('landing.product.evidence.scan.text'),
    ],
    [
      t('landing.product.evidence.verify.label'),
      t('landing.product.evidence.verify.title'),
      t('landing.product.evidence.verify.text'),
    ],
    [
      t('landing.product.evidence.control.label'),
      t('landing.product.evidence.control.title'),
      t('landing.product.evidence.control.text'),
    ],
  ],
  architectureSteps: [
    {
      icon: Layers3,
      title: t('landing.engine.step.import.title'),
      text: t('landing.engine.step.import.text'),
    },
    {
      icon: GitBranch,
      title: t('landing.engine.step.model.title'),
      text: t('landing.engine.step.model.text'),
    },
    {
      icon: Cpu,
      title: t('landing.engine.step.scans.title'),
      text: t('landing.engine.step.scans.text'),
    },
    {
      icon: Gauge,
      title: t('landing.engine.step.validation.title'),
      text: t('landing.engine.step.validation.text'),
    },
    {
      icon: Bot,
      title: t('landing.engine.step.control.title'),
      text: t('landing.engine.step.control.text'),
    },
  ],
  comparisonRows: [
    [t('landing.comparison.row.oneParam'), t('landing.comparison.row.landscape')],
    [t('landing.comparison.row.curve'), t('landing.comparison.row.zones')],
    [t('landing.comparison.row.manual'), t('landing.comparison.row.scanWorkflow')],
    [t('landing.comparison.row.overfit'), t('landing.comparison.row.fragility')],
    [t('landing.comparison.row.staticReport'), t('landing.comparison.row.observableBots')],
  ],
  comparisonProofRows: [
    [t('landing.comparison.proof.code.label'), t('landing.comparison.proof.code.text')],
    [t('landing.comparison.proof.scan.label'), t('landing.comparison.proof.scan.text')],
    [t('landing.comparison.proof.verify.label'), t('landing.comparison.proof.verify.text')],
    [t('landing.comparison.proof.run.label'), t('landing.comparison.proof.run.text')],
  ],
  reportSignals: [
    {
      icon: TrendingUp,
      title: t('landing.reports.signal.performance.title'),
      copy: t('landing.reports.signal.performance.copy'),
    },
    {
      icon: Database,
      title: t('landing.reports.signal.optimizer.title'),
      copy: t('landing.reports.signal.optimizer.copy'),
    },
    {
      icon: ClipboardCheck,
      title: t('landing.reports.signal.passport.title'),
      copy: t('landing.reports.signal.passport.copy'),
    },
  ] satisfies IconCard[],
  botSignals: [
    {
      icon: Bot,
      title: t('landing.bots.signal.workspace.title'),
      copy: t('landing.bots.signal.workspace.copy'),
    },
    {
      icon: Bell,
      title: t('landing.bots.signal.visibility.title'),
      copy: t('landing.bots.signal.visibility.copy'),
    },
    {
      icon: ShieldCheck,
      title: t('landing.bots.signal.degradation.title'),
      copy: t('landing.bots.signal.degradation.copy'),
    },
  ] satisfies IconCard[],
  workflowOutcomes: [
    [t('landing.workflow.outcome.robust.label'), t('landing.workflow.outcome.robust.text')],
    [t('landing.workflow.outcome.fragility.label'), t('landing.workflow.outcome.fragility.text')],
    [t('landing.workflow.outcome.nextAction.label'), t('landing.workflow.outcome.nextAction.text')],
  ],
  workflowSteps: [
    ['01', t('landing.workflow.step.import.title'), t('landing.workflow.step.import.text')],
    ['02', t('landing.workflow.step.scan.title'), t('landing.workflow.step.scan.text')],
    ['03', t('landing.workflow.step.verify.title'), t('landing.workflow.step.verify.text')],
    ['04', t('landing.workflow.step.control.title'), t('landing.workflow.step.control.text')],
  ],
  reportSourceRows: [
    t('landing.reports.source.backtest'),
    t('landing.reports.source.optimizer'),
    t('landing.reports.source.passport'),
    t('landing.reports.source.botHealth'),
  ],
  pricingBenchmarks: [
    [t('landing.plans.benchmark.validation.label'), t('landing.plans.benchmark.validation.text')],
    [t('landing.plans.benchmark.solo.label'), t('landing.plans.benchmark.solo.text')],
    [t('landing.plans.benchmark.team.label'), t('landing.plans.benchmark.team.text')],
    [t('landing.plans.benchmark.private.label'), t('landing.plans.benchmark.private.text')],
  ],
  demoFlowSteps: [
    ['01', t('landing.demo.flow.import.title'), t('landing.demo.flow.import.text')],
    ['02', t('landing.demo.flow.evidence.title'), t('landing.demo.flow.evidence.text')],
    ['03', t('landing.demo.flow.promote.title'), t('landing.demo.flow.promote.text')],
  ],
  reportSamples: buildReportSamples(t),
  plans: buildPlans(t),
  faqs: [
    {
      question: t('landing.faq.demo.question'),
      answer: t('landing.faq.demo.answer'),
    },
    {
      question: t('landing.faq.pine.question'),
      answer: t('landing.faq.pine.answer'),
    },
    {
      question: t('landing.faq.signal.question'),
      answer: t('landing.faq.signal.answer'),
    },
    {
      question: t('landing.faq.charting.question'),
      answer: t('landing.faq.charting.answer'),
    },
  ],
  validationPreview: {
    title: t('landing.preview.validation.title'),
    subtitle: t('landing.preview.validation.subtitle'),
    status: t('landing.preview.validation.status'),
    metrics: [
      {
        label: t('landing.preview.validation.metric.robustness.label'),
        value: t('landing.preview.validation.metric.robustness.value'),
        pct: 86,
        tone: 'emerald' as const,
      },
      {
        label: t('landing.preview.validation.metric.cliffs.label'),
        value: t('landing.preview.validation.metric.cliffs.value'),
        pct: 32,
        tone: 'sky' as const,
      },
      {
        label: t('landing.preview.validation.metric.overfit.label'),
        value: t('landing.preview.validation.metric.overfit.value'),
        pct: 48,
        tone: 'amber' as const,
      },
      {
        label: t('landing.preview.validation.metric.parity.label'),
        value: t('landing.preview.validation.metric.parity.value'),
        pct: 92,
        tone: 'emerald' as const,
      },
    ],
    stats: [
      ['18.4M', t('landing.preview.validation.stat.evaluations')],
      ['41', t('landing.preview.validation.stat.windows')],
      ['7', t('landing.preview.validation.stat.warnings')],
    ],
  },
  botOpsPreview: {
    title: t('landing.preview.bot.title'),
    subtitle: t('landing.preview.bot.subtitle'),
    status: t('landing.preview.bot.status'),
    metricCards: [
      [t('landing.preview.bot.metric.pnl.label'), '+3.8%', t('landing.preview.bot.metric.pnl.subcopy')],
      [
        t('landing.preview.bot.metric.position.label'),
        t('landing.preview.bot.metric.position.value'),
        t('landing.preview.bot.metric.position.subcopy'),
      ],
      [t('landing.preview.bot.metric.health.label'), '82/100', t('landing.preview.bot.metric.health.subcopy')],
    ],
    controlLoopLabel: t('landing.preview.bot.controlLoop.label'),
    controlLoopCadence: t('landing.preview.bot.controlLoop.cadence'),
    controlMetrics: [
      {
        label: t('landing.preview.bot.control.exact.label'),
        value: t('landing.preview.bot.control.exact.value'),
        pct: 100,
        tone: 'emerald' as const,
      },
      {
        label: t('landing.preview.bot.control.rescan.label'),
        value: t('landing.preview.bot.control.rescan.value'),
        pct: 58,
        tone: 'amber' as const,
      },
      {
        label: t('landing.preview.bot.control.regime.label'),
        value: t('landing.preview.bot.control.regime.value'),
        pct: 74,
        tone: 'sky' as const,
      },
      {
        label: t('landing.preview.bot.control.stop.label'),
        value: t('landing.preview.bot.control.stop.value'),
        pct: 86,
        tone: 'emerald' as const,
      },
    ],
    logTitle: t('landing.preview.bot.logTitle'),
    logStatus: t('landing.preview.bot.logStatus'),
    logLines: [
      t('landing.preview.bot.log.health'),
      t('landing.preview.bot.log.regime'),
      t('landing.preview.bot.log.order'),
      t('landing.preview.bot.log.degradation'),
      t('landing.preview.bot.log.nextVerify'),
    ],
  },
})

const buildReportSamples = (t: Translate): ReportSample[] => [
  {
    icon: BarChart3,
    eyebrow: t('landing.reportSample.backtest.eyebrow'),
    title: t('landing.reportSample.backtest.title'),
    source: t('landing.reportSample.backtest.source'),
    verdict: t('landing.reportSample.backtest.verdict'),
    tone: 'warn',
    summary: t('landing.reportSample.backtest.summary'),
    metrics: [
      { label: t('landing.reportSample.backtest.metric.netPnl'), value: '+12.4%' },
      { label: t('landing.reportSample.backtest.metric.maxDrawdown'), value: '-6.8%' },
      { label: t('landing.reportSample.backtest.metric.totalTrades'), value: '138' },
      { label: t('landing.reportSample.backtest.metric.profitFactor'), value: '1.64' },
    ],
    evidence: [
      {
        label: t('landing.reportSample.backtest.evidence.performance.label'),
        detail: t('landing.reportSample.backtest.evidence.performance.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.backtest.evidence.risk.label'),
        detail: t('landing.reportSample.backtest.evidence.risk.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.backtest.evidence.trade.label'),
        detail: t('landing.reportSample.backtest.evidence.trade.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.backtest.evidence.launch.label'),
        detail: t('landing.reportSample.backtest.evidence.launch.detail'),
        tone: 'warn',
      },
    ],
  },
  {
    icon: Grid3X3,
    eyebrow: t('landing.reportSample.optimizer.eyebrow'),
    title: t('landing.reportSample.optimizer.title'),
    source: t('landing.reportSample.optimizer.source'),
    verdict: t('landing.reportSample.optimizer.verdict'),
    tone: 'good',
    summary: t('landing.reportSample.optimizer.summary'),
    metrics: [
      { label: t('landing.reportSample.optimizer.metric.configs'), value: '184K / 2.1M' },
      { label: t('landing.reportSample.optimizer.metric.coverage'), value: '8.7%' },
      { label: t('landing.reportSample.optimizer.metric.confidence'), value: t('landing.common.high') },
      { label: t('landing.reportSample.optimizer.metric.fragility'), value: '0.14' },
    ],
    evidence: [
      {
        label: t('landing.reportSample.optimizer.evidence.bands.label'),
        detail: t('landing.reportSample.optimizer.evidence.bands.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.optimizer.evidence.influence.label'),
        detail: t('landing.reportSample.optimizer.evidence.influence.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.optimizer.evidence.quality.label'),
        detail: t('landing.reportSample.optimizer.evidence.quality.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.optimizer.evidence.edges.label'),
        detail: t('landing.reportSample.optimizer.evidence.edges.detail'),
        tone: 'warn',
      },
    ],
  },
  {
    icon: ClipboardCheck,
    eyebrow: t('landing.reportSample.passport.eyebrow'),
    title: t('landing.reportSample.passport.title'),
    source: t('landing.reportSample.passport.source'),
    verdict: t('landing.reportSample.passport.verdict'),
    tone: 'good',
    summary: t('landing.reportSample.passport.summary'),
    metrics: [
      { label: t('landing.reportSample.passport.metric.trust'), value: '78%' },
      { label: t('landing.reportSample.passport.metric.coverage'), value: '81%' },
      { label: t('landing.reportSample.passport.metric.exact'), value: t('landing.common.yes') },
      { label: t('landing.reportSample.passport.metric.bots'), value: t('landing.reportSample.passport.metric.botsValue') },
    ],
    evidence: [
      {
        label: t('landing.reportSample.passport.evidence.identity.label'),
        detail: t('landing.reportSample.passport.evidence.identity.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.passport.evidence.gates.label'),
        detail: t('landing.reportSample.passport.evidence.gates.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.passport.evidence.risk.label'),
        detail: t('landing.reportSample.passport.evidence.risk.detail'),
        tone: 'warn',
      },
      {
        label: t('landing.reportSample.passport.evidence.staleness.label'),
        detail: t('landing.reportSample.passport.evidence.staleness.detail'),
        tone: 'good',
      },
    ],
  },
  {
    icon: Bot,
    eyebrow: t('landing.reportSample.bot.eyebrow'),
    title: t('landing.reportSample.bot.title'),
    source: t('landing.reportSample.bot.source'),
    verdict: t('landing.reportSample.bot.verdict'),
    tone: 'good',
    summary: t('landing.reportSample.bot.summary'),
    metrics: [
      { label: t('landing.reportSample.bot.metric.health'), value: '82%' },
      { label: t('landing.reportSample.bot.metric.windows'), value: '76 / 84 / 79' },
      { label: t('landing.reportSample.bot.metric.regime'), value: '0.73' },
      { label: t('landing.reportSample.bot.metric.degradation'), value: '0.08' },
    ],
    evidence: [
      {
        label: t('landing.reportSample.bot.evidence.thresholds.label'),
        detail: t('landing.reportSample.bot.evidence.thresholds.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.bot.evidence.actions.label'),
        detail: t('landing.reportSample.bot.evidence.actions.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.bot.evidence.linkage.label'),
        detail: t('landing.reportSample.bot.evidence.linkage.detail'),
        tone: 'good',
      },
      {
        label: t('landing.reportSample.bot.evidence.review.label'),
        detail: t('landing.reportSample.bot.evidence.review.detail'),
        tone: 'warn',
      },
    ],
  },
]

const buildPlans = (t: Translate) => [
  {
    name: t('landing.plan.starter.name'),
    price: '$49',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.starter.fit'),
    features: [
      t('landing.plan.starter.feature.scan'),
      t('landing.plan.starter.feature.maps'),
      t('landing.plan.starter.feature.bot'),
      t('landing.plan.starter.feature.summary'),
    ],
  },
  {
    name: t('landing.plan.pro.name'),
    price: '$129',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.pro.fit'),
    features: [
      t('landing.plan.pro.feature.scans'),
      t('landing.plan.pro.feature.verify'),
      t('landing.plan.pro.feature.regimes'),
      t('landing.plan.pro.feature.bots'),
    ],
  },
  {
    name: t('landing.plan.team.name'),
    price: '$399',
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.team.fit'),
    features: [
      t('landing.plan.team.feature.workspaces'),
      t('landing.plan.team.feature.libraries'),
      t('landing.plan.team.feature.reports'),
      t('landing.plan.team.feature.bots'),
    ],
  },
  {
    name: t('landing.plan.private.name'),
    price: t('landing.plan.private.price'),
    cadence: t('landing.plan.cadence'),
    fit: t('landing.plan.private.fit'),
    features: [
      t('landing.plan.private.feature.compute'),
      t('landing.plan.private.feature.hosts'),
      t('landing.plan.private.feature.integrations'),
      t('landing.plan.private.feature.support'),
    ],
  },
]

export const heatmapCells = Array.from({ length: 126 }, (_, index) => {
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
