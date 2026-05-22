import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  FileCheck2,
  Gauge,
  GitBranch,
  Grid3X3,
  Layers3,
  Radar,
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
  { label: 'Reports', href: '#reports' },
  { label: 'Plans', href: '#plans' },
]

export const proofPoints = [
  { value: 'Pine-style', label: 'first strategy format' },
  { value: 'IR runtime', label: 'built for more frontends' },
  { value: 'CPU/GPU', label: 'large scan architecture' },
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
    title: 'Research needs repeatable proof',
    copy: 'Turn scans into structured reports that explain what held up, what failed, and where to dig next.',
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
    icon: ShieldCheck,
    title: 'Anti-overfitting reports',
    copy: 'Summarize fragility, parameter dependence, verification status, and next-step risk in one exportable view.',
  },
]

export const architectureSteps = [
  { icon: Layers3, title: 'Strategy frontend', text: 'Start with Pine-style logic and inputs.' },
  { icon: GitBranch, title: 'Internal IR', text: 'Normalize behavior into a shared execution layer.' },
  { icon: Cpu, title: 'Scan runtime', text: 'Run large parameter grids through optimized CPU/GPU paths.' },
  { icon: Gauge, title: 'Exact validation', text: 'Re-check promising candidates with stricter execution.' },
  { icon: BarChart3, title: 'Research report', text: 'Export robustness, regimes, and fragility evidence.' },
]

export const comparisonRows = [
  ['One parameter set', 'Full parameter landscape'],
  ['Best-looking curve', 'Robustness zones and cliffs'],
  ['Manual iteration', 'Large-scale scan workflow'],
  ['Hard to detect overfitting', 'Fragility and sensitivity signals'],
  ['Screenshot result', 'Repeatable validation report'],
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

export const plans = [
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

export const faqs = [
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
