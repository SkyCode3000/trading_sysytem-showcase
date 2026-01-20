import type { LineObject } from '../../lib/api'

export type OverlaySplit<T> = {
  main: T[]
  indicator: T[]
}

export type PaneProportions = {
  main: number
  indicator: number
}

export const splitByOverlay = <T extends { force_overlay?: boolean }>(
  items: T[],
  overlayEnabled: boolean
): OverlaySplit<T> => {
  const main: T[] = []
  const indicator: T[] = []
  for (const item of items) {
    if (overlayEnabled || item.force_overlay) {
      main.push(item)
    } else {
      indicator.push(item)
    }
  }
  return { main, indicator }
}

export const splitLinesByPane = (lines: LineObject[], overlayEnabled: boolean) => {
  const main: LineObject[] = []
  const indicator: LineObject[] = []
  const linePane = new Map<number, 'main' | 'indicator'>()
  for (const line of lines) {
    const isMain = overlayEnabled || line.force_overlay
    linePane.set(line.id, isMain ? 'main' : 'indicator')
    if (isMain) {
      main.push(line)
    } else {
      indicator.push(line)
    }
  }
  return { main, indicator, linePane }
}

export const resolvePaneStretch = (
  paneProportions: PaneProportions | undefined,
  hasIndicatorPane: boolean,
  hasVolumePane: boolean
) => {
  if (paneProportions && hasIndicatorPane) {
    const total = 1000
    return {
      mainStretch: Math.max(1, Math.round(paneProportions.main * total)),
      indicatorStretch: Math.max(1, Math.round(paneProportions.indicator * total)),
    }
  }

  const mainStretch = hasIndicatorPane ? (hasVolumePane ? 5 : 6) : hasVolumePane ? 9 : 10
  const indicatorStretch = hasVolumePane ? 3 : 4
  return { mainStretch, indicatorStretch }
}
