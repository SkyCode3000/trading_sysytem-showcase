import { create } from 'zustand'
import {
  readUserSettings,
  updateUserSettings,
  type BotsWorkspaceView,
} from '../lib/userSettings'

interface BotWorkspaceState {
  selectedBotId: string | null
  lastOpenedStrategyId: string | null
  view: BotsWorkspaceView
  setSelectedBotId: (id: string | null) => void
  setLastOpenedStrategyId: (id: string | null) => void
  setView: (view: BotsWorkspaceView) => void
}

const initialSettings = readUserSettings()
const initialSelectedBotId = initialSettings.botsWorkspace?.selectedBotId ?? null
const initialLastOpenedStrategyId =
  initialSettings.botsWorkspace?.lastOpenedStrategyId ??
  initialSettings.lastOpenedStrategyId ??
  null
const initialView = initialSettings.botsWorkspace?.view ?? 'monitor'

export const useBotWorkspaceStore = create<BotWorkspaceState>((set) => ({
  selectedBotId: initialSelectedBotId,
  lastOpenedStrategyId: initialLastOpenedStrategyId,
  view: initialView,
  setSelectedBotId: (selectedBotId) => {
    updateUserSettings({
      botsWorkspace: {
        selectedBotId,
      },
    })
    set({ selectedBotId })
  },
  setLastOpenedStrategyId: (lastOpenedStrategyId) => {
    updateUserSettings({
      botsWorkspace: {
        lastOpenedStrategyId,
      },
    })
    set({ lastOpenedStrategyId })
  },
  setView: (view) => {
    updateUserSettings({
      botsWorkspace: {
        view,
      },
    })
    set({ view })
  },
}))
