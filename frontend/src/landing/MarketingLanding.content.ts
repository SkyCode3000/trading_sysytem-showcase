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

export const navLinks = [
  { label: 'Workflow', href: '#workflow' },
  { label: 'Product', href: '#product' },
  { label: 'Bots', href: '#bots' },
  { label: 'Reports', href: '#reports' },
  { label: 'Plans', href: '#plans' },
]

export const proofPoints = [
  { value: 'Pine-style', label: 'strategy import first' },
  { value: 'Go / no-go', label: 'launch decision evidence' },
  { value: 'Rescan + stop', label: 'live drift control loop' },
]

export const painPoints: IconCard[] = [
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
    title: 'Reports alone do not manage live drift',
    copy: 'A validated candidate still needs paper/live observation, logs, orders, fills, rescans, and stop rules.',
  },
]

export const productPillars: IconCard[] = [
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
    icon: Bot,
    title: 'Bot launch and monitoring',
    copy: 'Promote verified settings into observable paper/live bots with PnL, positions, orders, fills, and logs.',
  },
  {
    icon: RefreshCw,
    title: 'Scheduled rescans',
    copy: 'Keep strategies under review with fresh health snapshots, regime fit, degradation checks, and auto-stop logic.',
  },
]

export const architectureSteps = [
  { icon: Layers3, title: 'Strategy import', text: 'Bring Pine-style logic, inputs, costs, and execution assumptions into one workspace.' },
  { icon: GitBranch, title: 'Behavior model', text: 'Normalize signals, orders, and settings so scans and reports compare the same strategy.' },
  { icon: Cpu, title: 'Fast scans', text: 'Explore broad parameter ranges through optimized CPU/GPU execution paths.' },
  { icon: Gauge, title: 'Exact validation', text: 'Re-check promising zones with stricter replay before any launch decision.' },
  { icon: Bot, title: 'Bot control loop', text: 'Promote carefully, observe live drift, rescan fresh data, reduce risk, or stop.' },
]

export const comparisonRows = [
  ['One parameter set', 'Full parameter landscape'],
  ['Best-looking curve', 'Robustness zones and cliffs'],
  ['Manual iteration', 'Large-scale scan workflow'],
  ['Hard to detect overfitting', 'Fragility and sensitivity signals'],
  ['Static report', 'Observable bots with rescan and stop rules'],
]

export const reportSignals: IconCard[] = [
  {
    icon: TrendingUp,
    title: 'Performance report',
    copy: 'Use real backtest fields: P&L, drawdown, trades, profit factor, Sharpe, Sortino, CAGR, margin, and trade stats.',
  },
  {
    icon: Database,
    title: 'Optimizer evidence',
    copy: 'Summarize evaluated configs, adaptive coverage, parameter influence, metric distributions, and local exact checks.',
  },
  {
    icon: ClipboardCheck,
    title: 'Passport and bot readiness',
    copy: 'Tie code hash, grid hash, health snapshots, gates, exact verification, risk, trust, and linked bots together.',
  },
]

export const botSignals: IconCard[] = [
  {
    icon: Bot,
    title: 'Paper/live bot workspace',
    copy: 'Turn verified candidates into running strategy instances with symbol, timeframe, settings, and risk state.',
  },
  {
    icon: Bell,
    title: 'Runtime visibility',
    copy: 'Track PnL, current position, orders, fills, execution logs, and manual intervention points.',
  },
  {
    icon: ShieldCheck,
    title: 'Controlled degradation',
    copy: 'Use scheduled rescans, health snapshots, regime fit, and exact pre-start checks to reduce or stop weak bots.',
  },
]

export const reportSamples: ReportSample[] = [
  {
    icon: BarChart3,
    eyebrow: 'Backtest report',
    title: 'Strategy performance summary',
    source: 'Generated from bars, trades, equity curve, syminfo, and strategy properties.',
    verdict: 'Research candidate',
    tone: 'warn',
    summary:
      'This is the report the current workspace can build from a strategy run: core performance, buy-and-hold comparison, risk ratios, trade distribution, run-up and drawdown episodes.',
    metrics: [
      { label: 'Net P&L', value: '+12.4%' },
      { label: 'Max equity drawdown', value: '-6.8%' },
      { label: 'Total trades', value: '138' },
      { label: 'Profit factor', value: '1.64' },
    ],
    evidence: [
      { label: 'Performance rows', detail: 'Open P&L, net P&L, gross profit/loss, commission, expected payoff.', tone: 'good' },
      { label: 'Risk rows', detail: 'Sharpe and Sortino are displayed when the equity curve supports them.', tone: 'good' },
      { label: 'Trade rows', detail: 'Win rate, avg win/loss, largest win/loss, bars in winning and losing trades.', tone: 'good' },
      { label: 'Launch gate', detail: 'A good curve still needs robustness and exact verification before promotion.', tone: 'warn' },
    ],
  },
  {
    icon: Grid3X3,
    eyebrow: 'Optimizer report',
    title: 'Robustness and parameter landscape',
    source: 'Generated from optimization runs, sampled settings, metric bands, and local exact checks.',
    verdict: 'Stable zone found',
    tone: 'good',
    summary:
      'The optimizer report should explain the whole surface, not only the best row: coverage, sampled combinations, metric distributions, top parameters, fragile edges, and exact follow-up.',
    metrics: [
      { label: 'Evaluated configs', value: '184K / 2.1M' },
      { label: 'Coverage', value: '8.7%' },
      { label: 'Seed confidence', value: 'High' },
      { label: 'Fragility penalty', value: '0.14' },
    ],
    evidence: [
      { label: 'Metric bands', detail: 'Min, p10, median, p90, max, and sample count per optimizer metric.', tone: 'good' },
      { label: 'Parameter influence', detail: 'Top inputs, preferred values, score range, and worst-value warnings.', tone: 'good' },
      { label: 'Scan quality', detail: 'Confidence, recommendation, seed stability, random baseline, and local exact ratio.', tone: 'good' },
      { label: 'Fragile edges', detail: 'Narrow peaks are marked as research risk instead of presented as proof.', tone: 'warn' },
    ],
  },
  {
    icon: ClipboardCheck,
    eyebrow: 'Passport artifact',
    title: 'Readiness and audit trail',
    source: 'Generated from readiness gates, identity hashes, health snapshots, and bot links.',
    verdict: 'Paper-ready',
    tone: 'good',
    summary:
      'The passport is the compact certification-style artifact: readiness, trust, risk, gates, stale reasons, code checksum, grid hash, market coverage, confidence, and next action.',
    metrics: [
      { label: 'Trust score', value: '78%' },
      { label: 'Coverage score', value: '81%' },
      { label: 'Exact verified', value: 'Yes' },
      { label: 'Linked bots', value: '1 running' },
    ],
    evidence: [
      { label: 'Identity', detail: 'Code checksum, script version, grid hash, artifact key, and formula version.', tone: 'good' },
      { label: 'Validation gates', detail: 'Compile, scan, health, market coverage, confidence, and exact verification.', tone: 'good' },
      { label: 'Risk label', detail: 'Risk is stored beside blockers, warnings, and the next recommended action.', tone: 'warn' },
      { label: 'Staleness', detail: 'Changed code, data, grid, or health snapshot can make the passport stale.', tone: 'good' },
    ],
  },
  {
    icon: Bot,
    eyebrow: 'Bot health report',
    title: 'Runtime monitor and degradation control',
    source: 'Generated from bot state, health snapshots, policies, rescans, and action history.',
    verdict: 'Auto-control armed',
    tone: 'good',
    summary:
      'After launch, the report switches from historical proof to live supervision: short/mid/long health, regime score, degradation, fragility, policy thresholds, and action history.',
    metrics: [
      { label: 'Health score', value: '82%' },
      { label: 'Short / Mid / Long', value: '76 / 84 / 79' },
      { label: 'Regime fit', value: '0.73' },
      { label: 'Degradation', value: '0.08' },
    ],
    evidence: [
      { label: 'Policy thresholds', detail: 'Start threshold, stop threshold, max degradation, cooldown, pre-start verify.', tone: 'good' },
      { label: 'Control action log', detail: 'Records would-start, would-stop, exact verify, rescan, start, stop, and errors.', tone: 'good' },
      { label: 'Bot linkage', detail: 'Status, symbol, timeframe, mode, updated time, and linked/running counts.', tone: 'good' },
      { label: 'Manual review', detail: 'Weak health can reduce confidence before it disables a strategy.', tone: 'warn' },
    ],
  },
]

export const plans = [
  {
    name: 'Starter',
    price: '$49',
    cadence: '/mo',
    fit: 'Validate individual ideas and paper-run early candidates',
    features: ['Basic scan budget', 'Parameter maps', '1 paper bot', 'Exportable summary'],
  },
  {
    name: 'Pro',
    price: '$129',
    cadence: '/mo',
    fit: 'Serious solo traders and Pine strategy authors',
    features: ['Deep scan budgets', 'Exact verification', 'Regime diagnostics', '5 paper/live bots'],
  },
  {
    name: 'Team',
    price: '$399',
    cadence: '/mo',
    fit: 'Small systematic teams and shared research desks',
    features: ['Shared workspaces', 'Strategy libraries', 'Team reports', '25 managed bots'],
  },
  {
    name: 'Private Research',
    price: 'from $1,500',
    cadence: '/mo',
    fit: 'Private compute, custom data, and broker workflows',
    features: ['Dedicated compute', 'Private bot hosts', 'Custom data and broker integrations', 'Priority support'],
  },
]

export const faqs = [
  {
    question: 'What happens in a private demo?',
    answer:
      'We walk through the complete decision path: import a strategy, inspect the backtest, scan nearby settings, review fragile zones, and decide what would be needed before a paper bot.',
  },
  {
    question: 'Is Stratix only for Pine-style strategies?',
    answer:
      'Pine-style logic is the first practical frontend. The product category is broader: a validation engine built around an internal runtime, scan pipeline, verification, and reports.',
  },
  {
    question: 'Is this a signal service?',
    answer:
      'No. Traders bring their own logic. Stratix helps test whether the idea is robust enough to deserve paper/live observation and continued control.',
  },
  {
    question: 'Does Stratix replace charting tools?',
    answer:
      'No. Stratix focuses on validation, parameter landscapes, diagnostics, bot operations, and degradation control. It is designed as the layer between strategy code and controlled deployment.',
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
