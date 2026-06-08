import {
  Activity,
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
import type { IconCard, Translate } from './MarketingLanding.contentTypes'
import { buildPlans } from './MarketingLanding.plans'
import { buildReportSamples } from './MarketingLanding.reportSamples'

export const buildMarketingLandingContent = (t: Translate) => ({
  navLinks: [
    { label: t('landing.nav.workflow'), href: '#workflow' },
    { label: t('landing.nav.product'), href: '#product' },
    { label: t('landing.nav.bots'), href: '#bots' },
    { label: t('landing.nav.reports'), href: '#reports' },
    { label: t('landing.nav.plans'), href: '#plans' },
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
