import { readUserSettings, updateUserSettings } from '../../../lib/userSettings'

export type LabScript = {
  id: string
  name: string
  kind?: string | null
  isPublic?: boolean
  is_public?: boolean
}

export const initialLabSettings = readUserSettings().strategyLab

export const stateToneClassName = (state?: string) => {
  if (state === 'ready' || state === 'running') {
    return 'border-[hsl(var(--tv-green)/0.30)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]'
  }
  if (state === 'blocked' || state === 'stop_required') {
    return 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.10)] text-destructive'
  }
  if (state === 'optimizing' || state === 'preparing') {
    return 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]'
  }
  return 'border-[hsl(var(--tv-amber)/0.30)] bg-[hsl(var(--tv-amber)/0.10)] text-[hsl(var(--tv-amber))]'
}

export const formatLabPercent = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : '-'

export const persistLabState = (scriptIds: string[], selectedScriptId: string | null) => {
  updateUserSettings({
    strategyLab: {
      scriptIds,
      selectedScriptId,
    },
  })
}
