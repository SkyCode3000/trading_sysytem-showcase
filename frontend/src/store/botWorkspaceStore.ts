import { create } from 'zustand'
import {
  readUserSettings,
  updateUserSettings,
  type BotsWorkspaceView,
} from '../lib/userSettings'

interface BotWorkspaceState {
  selectedBotId: string | null
  view: BotsWorkspaceView
  setSelectedBotId: (id: string | null) => void
  setView: (view: BotsWorkspaceView) => void
}

const initialSelectedBotId = readUserSettings().botsWorkspace?.selectedBotId ?? null
const initialView = readUserSettings().botsWorkspace?.view ?? 'monitor'

export const useBotWorkspaceStore = create<BotWorkspaceState>((set) => ({
  selectedBotId: initialSelectedBotId,
  view: initialView,
  setSelectedBotId: (selectedBotId) => {
    updateUserSettings({
      botsWorkspace: {
        selectedBotId,
      },
    })
    set({ selectedBotId })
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
