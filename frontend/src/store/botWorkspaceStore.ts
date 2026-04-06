import { create } from 'zustand'
import { readUserSettings, updateUserSettings } from '../lib/userSettings'

interface BotWorkspaceState {
  selectedBotId: string | null
  setSelectedBotId: (id: string | null) => void
}

const initialSelectedBotId = readUserSettings().botsWorkspace?.selectedBotId ?? null

export const useBotWorkspaceStore = create<BotWorkspaceState>((set) => ({
  selectedBotId: initialSelectedBotId,
  setSelectedBotId: (selectedBotId) => {
    updateUserSettings({
      botsWorkspace: {
        selectedBotId,
      },
    })
    set({ selectedBotId })
  },
}))
