import { create } from 'zustand'

interface BotDraftState {
  draft:
    | {
        strategyId: string
        symbol: string
        timeframe: string
        inputs: Record<string, unknown>
      }
    | null
  setDraft: (draft: {
    strategyId: string
    symbol: string
    timeframe: string
    inputs: Record<string, unknown>
  }) => void
  clearDraft: () => void
}

export const useBotDraftStore = create<BotDraftState>((set) => ({
  draft: null,
  setDraft: (draft) => set({ draft }),
  clearDraft: () => set({ draft: null }),
}))
