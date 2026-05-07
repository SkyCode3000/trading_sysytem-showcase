import { api } from '../../../lib/api'
import {
  readUserSettings,
  updateUserSettings,
  type StrategyWorkspaceSmartRunState,
} from '../../../lib/userSettings'

const isSettingsRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const uniqueScriptIds = (ids: string[]) =>
  Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)))

export const readRemovedWorkspaceScriptIds = () =>
  readUserSettings().strategyWorkspace?.removedScriptIds ?? []

export const readProfileRemovedWorkspaceScriptIds = (
  settings?: Record<string, unknown>,
) => {
  const strategyWorkspace = settings?.strategyWorkspace
  if (!isSettingsRecord(strategyWorkspace)) return []
  const removedScriptIds = strategyWorkspace.removedScriptIds
  return Array.isArray(removedScriptIds)
    ? uniqueScriptIds(removedScriptIds.filter((id): id is string => typeof id === 'string'))
    : []
}

export const persistRemovedWorkspaceScriptIds = (removedScriptIds: string[]) => {
  const normalized = uniqueScriptIds(removedScriptIds)
  updateUserSettings({ strategyWorkspace: { removedScriptIds: normalized } })
  void api
    .getProfile()
    .then((profile) => {
      const settings = isSettingsRecord(profile.settings) ? profile.settings : {}
      const strategyWorkspace = isSettingsRecord(settings.strategyWorkspace)
        ? settings.strategyWorkspace
        : {}
      return api.updateProfile({
        settings: {
          ...settings,
          strategyWorkspace: {
            ...strategyWorkspace,
            removedScriptIds: normalized,
          },
        },
      })
    })
    .catch(() => {
      // Local settings still keep the workspace clean if profile sync is unavailable.
    })
}

export const loadProfileRemovedWorkspaceScriptIds = async () => {
  const profile = await api.getProfile()
  return readProfileRemovedWorkspaceScriptIds(profile.settings)
}

export const persistLocalRemovedWorkspaceScriptIds = (removedScriptIds: string[]) => {
  updateUserSettings({
    strategyWorkspace: { removedScriptIds: uniqueScriptIds(removedScriptIds) },
  })
}

export type PersistedStrategySmartRuns = Record<string, StrategyWorkspaceSmartRunState>

export const readWorkspaceSmartRuns = (): PersistedStrategySmartRuns =>
  readUserSettings().strategyWorkspace?.smartRuns ?? {}

const pruneSmartRuns = (smartRuns: PersistedStrategySmartRuns): PersistedStrategySmartRuns => {
  const cutoff = Date.now() - 7 * 24 * 60 * 60_000
  return Object.fromEntries(
    Object.entries(smartRuns).filter(([, state]) => {
      if (state.status === 'running') return true
      return typeof state.updatedAt !== 'number' || state.updatedAt >= cutoff
    }),
  )
}

export const persistWorkspaceSmartRuns = (smartRuns: PersistedStrategySmartRuns) => {
  updateUserSettings({ strategyWorkspace: { smartRuns: pruneSmartRuns(smartRuns) } })
}
