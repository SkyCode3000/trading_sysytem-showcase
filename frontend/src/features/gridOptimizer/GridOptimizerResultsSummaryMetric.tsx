interface GridOptimizerResultsSummaryMetricProps {
  label: string
  value: string
  valueClassName?: string
}

export default function GridOptimizerResultsSummaryMetric({
  label,
  value,
  valueClassName,
}: GridOptimizerResultsSummaryMetricProps) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold ${valueClassName ?? 'text-foreground'}`}>{value}</div>
    </div>
  )
}
