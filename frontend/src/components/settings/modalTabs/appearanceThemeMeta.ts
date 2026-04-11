export const THEME_META: Record<string, { description: string; swatches: string[] }> = {
  'dark-pro': {
    description: 'Low-glare dark workspace tuned for charts and dense information.',
    swatches: ['bg-slate-950', 'bg-sky-500', 'bg-emerald-400'],
  },
  'light-pro': {
    description: 'Bright neutral surfaces for day sessions and documentation-heavy work.',
    swatches: ['bg-white', 'bg-slate-300', 'bg-sky-600'],
  },
  contrast: {
    description: 'High-contrast mode with sharper edges and stronger highlight separation.',
    swatches: ['bg-zinc-950', 'bg-yellow-400', 'bg-white'],
  },
}
