import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Bell,
  Bot,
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
  Zap,
} from 'lucide-react'

export type IconCard = {
  icon: LucideIcon
  title: string
  copy: string
}

export const navLinks = [
  { label: 'Product', href: '#product' },
  { label: 'Engine', href: '#engine' },
  { label: 'Bots', href: '#bots' },
  { label: 'Reports', href: '#reports' },
  { label: 'Plans', href: '#plans' },
]

export const proofPoints = [
  { value: 'Pine-style', label: 'first strategy format' },
  { value: 'Scan -> bot', label: 'full lifecycle workflow' },
  { value: 'Auto-stop', label: 'degradation control loop' },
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
  { icon: Layers3, title: 'Strategy frontend', text: 'Start with Pine-style logic and inputs.' },
  { icon: GitBranch, title: 'Internal IR', text: 'Normalize behavior into a shared execution layer.' },
  { icon: Cpu, title: 'Scan runtime', text: 'Run large parameter grids through optimized CPU/GPU paths.' },
  { icon: Gauge, title: 'Exact validation', text: 'Re-check promising candidates with stricter execution.' },
  { icon: Bot, title: 'Bot control loop', text: 'Launch, observe, rescan, reduce, or stop strategy instances.' },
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
