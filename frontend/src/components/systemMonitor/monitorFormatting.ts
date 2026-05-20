const EM_DASH = '\u2014'

export const formatPercent = (value: number | null | undefined, digits = 1) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0.0%'
  return `${value.toFixed(digits)}%`
}

export const formatBytes = (bytes: number | null | undefined) => {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  return `${value >= 100 || unitIndex === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIndex]}`
}

export const formatUptime = (seconds: number | null | undefined) => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return '0m'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)

  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export const formatFrequency = (mhz: number | null | undefined) => {
  if (typeof mhz !== 'number' || !Number.isFinite(mhz) || mhz <= 0) return 'Unknown'
  if (mhz >= 1000) return `${(mhz / 1000).toFixed(2)} GHz`
  return `${mhz.toFixed(0)} MHz`
}

export const formatWatts = (watts: number | null | undefined) => {
  if (typeof watts !== 'number' || !Number.isFinite(watts) || watts <= 0) return EM_DASH
  return `${watts.toFixed(watts >= 100 ? 0 : 1)} W`
}

export const formatTemperature = (celsius: number | null | undefined) => {
  if (typeof celsius !== 'number' || !Number.isFinite(celsius)) return EM_DASH
  return `${celsius.toFixed(1)}\u00B0C`
}

export const formatUpdatedAgo = (timestamp: number | null | undefined, now: number) => {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return 'Waiting for data'
  const deltaMs = Math.max(0, now - timestamp)

  if (deltaMs < 1000) return 'just now'
  if (deltaMs < 60_000) return `${Math.round(deltaMs / 1000)}s ago`
  return `${Math.round(deltaMs / 60_000)}m ago`
}
