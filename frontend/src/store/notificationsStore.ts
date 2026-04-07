import { create } from 'zustand'
import { api, type NotificationSettingsResponse, type UserNotification } from '../lib/api'

type NotificationsState = {
  notifications: UserNotification[]
  unreadCount: number
  settings: NotificationSettingsResponse | null
  isLoading: boolean
  isSavingSettings: boolean
  isTestingTelegram: boolean
  error: string | null
  initialized: boolean
  initialize: () => Promise<void>
  reset: () => void
  clearError: () => void
  applyIncomingNotification: (notification: UserNotification) => void
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  saveSettings: (
    patch: Partial<{
      in_app_enabled: boolean
      telegram_enabled: boolean
      telegram_chat_id: string | null
      strategy_compile_enabled: boolean
      optimizer_enabled: boolean
      bot_status_enabled: boolean
    }>
  ) => Promise<NotificationSettingsResponse | null>
  sendTestTelegram: () => Promise<boolean>
}

const mergeNotifications = (
  current: UserNotification[],
  incoming: UserNotification
): UserNotification[] => {
  const next = [incoming, ...current.filter((item) => item.id !== incoming.id)]
  next.sort((left, right) => right.created_at - left.created_at)
  return next.slice(0, 200)
}

const markReadLocal = (notifications: UserNotification[], id: string) =>
  notifications.map((item) =>
    item.id === id && !item.read_at
      ? {
          ...item,
          read_at: Date.now(),
        }
      : item
  )

const markAllReadLocal = (notifications: UserNotification[]) => {
  const now = Date.now()
  return notifications.map((item) => (item.read_at ? item : { ...item, read_at: now }))
}

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
  notifications: [],
  unreadCount: 0,
  settings: null,
  isLoading: false,
  isSavingSettings: false,
  isTestingTelegram: false,
  error: null,
  initialized: false,

  initialize: async () => {
    set({ isLoading: true, error: null })
    try {
      const [inbox, settings] = await Promise.all([
        api.listNotifications(50),
        api.getNotificationSettings(),
      ])
      set({
        notifications: inbox.notifications,
        unreadCount: inbox.unread_count,
        settings,
        isLoading: false,
        initialized: true,
      })
    } catch (error) {
      set({
        isLoading: false,
        initialized: true,
        error:
          error instanceof Error ? error.message : 'Failed to load notifications',
      })
    }
  },

  reset: () =>
    set({
      notifications: [],
      unreadCount: 0,
      settings: null,
      isLoading: false,
      isSavingSettings: false,
      isTestingTelegram: false,
      error: null,
      initialized: false,
    }),

  clearError: () => set({ error: null }),

  applyIncomingNotification: (notification) =>
    set((state) => ({
      notifications: mergeNotifications(state.notifications, notification),
      unreadCount:
        notification.read_at || state.notifications.some((item) => item.id === notification.id)
          ? state.unreadCount
          : state.unreadCount + 1,
    })),

  markRead: async (id) => {
    const existing = get().notifications.find((item) => item.id === id)
    if (!existing || existing.read_at) {
      return
    }
    set((state) => ({
      notifications: markReadLocal(state.notifications, id),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }))
    try {
      const response = await api.markNotificationRead(id)
      set({ unreadCount: response.unread_count })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to mark notification as read',
      })
    }
  },

  markAllRead: async () => {
    const hasUnread = get().notifications.some((item) => !item.read_at)
    if (!hasUnread) return
    set((state) => ({
      notifications: markAllReadLocal(state.notifications),
      unreadCount: 0,
    }))
    try {
      const response = await api.markAllNotificationsRead()
      set({ unreadCount: response.unread_count })
    } catch (error) {
      set({
        error:
          error instanceof Error ? error.message : 'Failed to mark notifications as read',
      })
    }
  },

  saveSettings: async (patch) => {
    set({ isSavingSettings: true, error: null })
    try {
      const settings = await api.updateNotificationSettings(patch)
      set({ settings, isSavingSettings: false })
      return settings
    } catch (error) {
      set({
        isSavingSettings: false,
        error:
          error instanceof Error ? error.message : 'Failed to save notification settings',
      })
      return null
    }
  },

  sendTestTelegram: async () => {
    set({ isTestingTelegram: true, error: null })
    try {
      await api.sendTestTelegramNotification()
      set({ isTestingTelegram: false })
      return true
    } catch (error) {
      set({
        isTestingTelegram: false,
        error:
          error instanceof Error ? error.message : 'Failed to send Telegram test message',
      })
      return false
    }
  },
}))
