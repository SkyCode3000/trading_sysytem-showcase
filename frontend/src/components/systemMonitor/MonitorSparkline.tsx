type MonitorSparklineProps = {
  values: number[]
  height?: number
  stroke: string
  fill?: string
  min?: number
  max?: number
  strokeWidth?: number
}

const DEFAULT_HEIGHT = 78
const DEFAULT_STROKE_WIDTH = 1.3

export default function MonitorSparkline({
  values,
  height = DEFAULT_HEIGHT,
  stroke,
  fill,
  min,
  max,
  strokeWidth = DEFAULT_STROKE_WIDTH,
}: MonitorSparklineProps) {
  if (values.length === 0) {
    return (
      <div className="flex h-[78px] items-center justify-center rounded-[14px] border border-dashed border-border/55 bg-[hsl(var(--surface-soft)/0.18)] text-[11px] text-muted-foreground">
        Waiting for samples
      </div>
    )
  }

  const paddingX = 2
  const paddingY = 6
  const safeMin = typeof min === 'number' ? min : Math.min(...values)
  const safeMax = typeof max === 'number' ? max : Math.max(...values)
  const span = Math.max(1, safeMax - safeMin)
  const width = 100
  const innerWidth = width - paddingX * 2
  const innerHeight = height - paddingY * 2
  const step = values.length <= 1 ? innerWidth : innerWidth / (values.length - 1)
  const coordinates = values.map((value, index) => {
    const x = paddingX + index * step
    const normalized = (value - safeMin) / span
    const y = paddingY + innerHeight - normalized * innerHeight
    return {
      x,
      y: Number.isFinite(y) ? y : height,
    }
  })

  const linePath = coordinates
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`)
    .join(' ')
  const areaPath = `${linePath} L ${paddingX + innerWidth} ${height - paddingY} L ${paddingX} ${height - paddingY} Z`
  const lastPoint = coordinates[coordinates.length - 1]

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="h-[78px] w-full overflow-visible rounded-[14px]"
      aria-hidden="true"
    >
      <line
        x1={paddingX}
        x2={paddingX + innerWidth}
        y1={height - paddingY}
        y2={height - paddingY}
        stroke="hsl(var(--border) / 0.28)"
        strokeWidth="0.8"
        vectorEffect="non-scaling-stroke"
      />
      {fill ? <path d={areaPath} fill={fill} /> : null}
      <path
        d={linePath}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      {lastPoint ? (
        <circle
          cx={lastPoint.x}
          cy={lastPoint.y}
          r="1.35"
          fill={stroke}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
    </svg>
  )
}
