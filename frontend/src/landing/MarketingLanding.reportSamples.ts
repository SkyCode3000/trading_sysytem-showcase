import { BarChart3, Bot, ClipboardCheck, Grid3X3 } from 'lucide-react'
import type { ReportSample, Translate } from './MarketingLanding.contentTypes'

export const buildReportSamples = (t: Translate): ReportSample[] => [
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
