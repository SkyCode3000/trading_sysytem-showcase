export type ScrollMetrics = {
  scrollHeight: number
  scrollTop: number
  clientHeight: number
}

export const resolveBottomScrollTop = ({ scrollHeight, clientHeight }: ScrollMetrics) =>
  Math.max(0, scrollHeight - clientHeight)

export const isNearScrollBottom = (
  { scrollHeight, scrollTop, clientHeight }: ScrollMetrics,
  thresholdPx: number,
) => scrollHeight - scrollTop - clientHeight < thresholdPx

export const shouldKeepAutoScrollPinned = ({
  metrics,
  thresholdPx,
  now,
  programmaticScrollUntil,
}: {
  metrics: ScrollMetrics
  thresholdPx: number
  now: number
  programmaticScrollUntil: number
}) => now < programmaticScrollUntil || isNearScrollBottom(metrics, thresholdPx)
