import type { AppEvent } from './appEventsSocket'

const coalescedEventKey = (event: AppEvent): string | null => {
  if (event.type === 'bot_update') return `${event.type}:${event.bot_id}`
  if (event.type === 'backtest_progress') return `${event.type}:${event.run_id}`
  if (event.type === 'optimizer_update') return `${event.type}:${event.run_id}`
  if (event.type === 'script_compile_update') return `${event.type}:${event.script_id}`
  if (event.type === 'tradingview_collector_update') return event.type
  if (event.type === 'tradingview_run_update') return event.type
  return null
}

export const coalesceAppEvents = (events: AppEvent[]): AppEvent[] => {
  const result: AppEvent[] = []
  const indexByKey = new Map<string, number>()
  events.forEach((event) => {
    const key = coalescedEventKey(event)
    if (!key) {
      result.push(event)
      return
    }
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, result.length)
      result.push(event)
      return
    }
    result[existingIndex] = event
  })
  return result
}
