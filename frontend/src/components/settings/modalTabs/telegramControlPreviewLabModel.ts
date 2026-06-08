export function formatTelegramPreviewDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export function formatTelegramLatency(value?: number | null) {
  return typeof value === 'number' ? `${value} ms` : 'none'
}
