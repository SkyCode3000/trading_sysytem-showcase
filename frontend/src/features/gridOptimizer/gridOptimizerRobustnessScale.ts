export type RobustnessScoreTone = 'good' | 'warning' | 'danger'

export const robustnessToneForScore = (score: number): RobustnessScoreTone => {
  if (score >= 72) return 'good'
  if (score >= 48) return 'warning'
  return 'danger'
}

export const robustnessToneColorVar = (tone: RobustnessScoreTone) => {
  if (tone === 'good') return '--tv-green'
  if (tone === 'warning') return '--tv-amber'
  return '--tv-red'
}

export const robustnessMetricColorHex = (score: number) => {
  const tone = robustnessToneForScore(score)
  if (tone === 'good') return '#34d399'
  if (tone === 'warning') return '#f6c35b'
  return '#f87171'
}

export const robustnessHeatmapCellStyle = (score: number, selected: boolean) => {
  const alpha = 0.09 + (Math.max(0, Math.min(100, score)) / 100) * 0.27
  const colorVar = robustnessToneColorVar(robustnessToneForScore(score))
  return {
    background: `linear-gradient(135deg, hsl(var(${colorVar}) / ${alpha}), hsl(var(${colorVar}) / ${alpha * 0.42}))`,
    boxShadow: selected
      ? `0 0 0 1px hsl(var(--primary) / 0.55), inset 0 1px 0 hsl(0 0% 100% / 0.08)`
      : 'inset 0 1px 0 hsl(0 0% 100% / 0.04)',
  }
}
