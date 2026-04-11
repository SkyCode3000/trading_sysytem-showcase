import { create } from 'zustand'
import {
  readUserSettings,
  updateUserSettings,
  type BotsWorkspaceView,
} from '../lib/userSettings'

interface BotWorkspaceState {
  selectedBotId: string | null
  lastOpenedScriptId: string | null
  view: BotsWorkspaceView
  setSelectedBotId: (id: string | null) => void
  setLastOpenedScriptId: (id: string | null) => void
  setView: (view: BotsWorkspaceView) => void
}

const initialSettings = readUserSettings()
const initialSelectedBotId = initialSettings.botsWorkspace?.selectedBotId ?? null
const initialLastOpenedScriptId =
  initialSettings.botsWorkspace?.lastOpenedScriptId ??
  initialSettings.lastOpenedScriptId ??
  null
const initialView = initialSettings.botsWorkspace?.view ?? 'monitor'

export const useBotWorkspaceStore = create<BotWorkspaceState>((set) => ({
  selectedBotId: initialSelectedBotId,
  lastOpenedScriptId: initialLastOpenedScriptId,
  view: initialView,
  setSelectedBotId: (selectedBotId) => {
    updateUserSettings({
      botsWorkspace: {
        selectedBotId,
      },
    })
    set({ selectedBotId })
  },
  setLastOpenedScriptId: (lastOpenedScriptId) => {
    updateUserSettings({
      botsWorkspace: {
        lastOpenedScriptId,
      },
    })
    set({ lastOpenedScriptId })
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
