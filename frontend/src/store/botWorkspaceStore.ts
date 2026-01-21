import { create } from 'zustand'

interface BotWorkspaceState {
  selectedBotId: string | null
  setSelectedBotId: (id: string | null) => void
}

export const useBotWorkspaceStore = create<BotWorkspaceState>((set) => ({
  selectedBotId: null,
  setSelectedBotId: (selectedBotId) => set({ selectedBotId }),
}))
