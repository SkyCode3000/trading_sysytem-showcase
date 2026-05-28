import { create } from 'zustand'
import { api } from '../lib/api'
import { authTokens } from '../lib/authTokens'

interface AuthUser {
  id: string
  email: string
  displayName?: string | null
  roles: string[]
  permissions: string[]
  isAdmin: boolean
}

interface AuthState {
  user: AuthUser | null
  isReady: boolean
  isLoading: boolean
  error: string | null
  initialize: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, displayName?: string) => Promise<void>
  logout: () => void
}

const mapUser = (payload: {
  id: string
  email: string
  display_name?: string | null
  roles?: string[]
  permissions?: string[]
  is_admin?: boolean
}): AuthUser => ({
  id: payload.id,
  email: payload.email,
  displayName: payload.display_name ?? null,
  roles: payload.roles ?? [],
  permissions: payload.permissions ?? [],
  isAdmin: payload.is_admin ?? false,
})

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isReady: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    set({ isLoading: true, error: null })
    try {
      const accessToken = authTokens.getAccessToken()
      const refreshToken = authTokens.getRefreshToken()
      if (!accessToken && refreshToken) {
        const refreshed = await api.refresh(refreshToken)
        authTokens.setTokens(refreshed.access_token, refreshed.refresh_token)
      }
      if (authTokens.getAccessToken()) {
        const me = await api.me()
        set({ user: mapUser(me) })
      }
    } catch (err) {
      authTokens.clear()
      set({ user: null, error: err instanceof Error ? err.message : 'Auth failed' })
    } finally {
      set({ isReady: true, isLoading: false })
    }
  },

  login: async (email, password) => {
    set({ isLoading: true, error: null })
    try {
      const res = await api.login(email, password)
      authTokens.setTokens(res.access_token, res.refresh_token)
      const me = await api.me()
      set({ user: mapUser(me) })
    } catch (err) {
      authTokens.clear()
      set({ user: null, error: err instanceof Error ? err.message : 'Login failed' })
      throw err
    } finally {
      set({ isLoading: false })
    }
  },

  register: async (email, password, displayName) => {
    set({ isLoading: true, error: null })
    try {
      const res = await api.register(email, password, displayName)
      authTokens.setTokens(res.access_token, res.refresh_token)
      const me = await api.me()
      set({ user: mapUser(me) })
    } catch (err) {
      authTokens.clear()
      set({ user: null, error: err instanceof Error ? err.message : 'Registration failed' })
      throw err
    } finally {
      set({ isLoading: false })
    }
  },

  logout: () => {
    authTokens.clear()
    set({ user: null })
  },
}))
