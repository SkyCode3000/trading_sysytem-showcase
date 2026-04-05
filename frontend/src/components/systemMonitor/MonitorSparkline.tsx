type MonitorSparklineProps = {
  values: number[]
  height?: number
  stroke: string
  fill?: string
  min?: number
  max?: number
}

const DEFAULT_HEIGHT = 88

export default function MonitorSparkline({
  values,
  height = DEFAULT_HEIGHT,
  stroke,
  fill,
  min,
  max,
}: MonitorSparklineProps) {
  if (values.length === 0) {
    return (
      <div className="flex h-[88px] items-center justify-center rounded-2xl border border-dashed border-border/60 bg-[hsl(var(--surface-soft)/0.28)] text-[11px] text-muted-foreground">
        Waiting for samples
      </div>
    )
  }

  const safeMin = typeof min === 'number' ? min : Math.min(...values)
  const safeMax = typeof max === 'number' ? max : Math.max(...values)
  const span = Math.max(1, safeMax - safeMin)
  const width = 100
  const step = values.length <= 1 ? width : width / (values.length - 1)
  const coordinates = values.map((value, index) => {
    const x = index * step
    const normalized = (value - safeMin) / span
    const y = height - normalized * height
    return {
      x,
      y: Number.isFinite(y) ? y : height,
    }
  })

  const points = coordinates.map((point) => `${point.x},${point.y}`).join(' ')
  const areaSegments = coordinates.map((point) => `L ${point.x} ${point.y}`).join(' ')
  const areaPath = `M 0 ${height} ${areaSegments} L ${width} ${height} Z`

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-[88px] w-full overflow-visible rounded-2xl"
      aria-hidden="true"
    >
      {fill ? <path d={areaPath} fill={fill} /> : null}
      <polyline
        points={points}
        fill="none"
        stroke={stroke}
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}
