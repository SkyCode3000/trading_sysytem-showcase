import { client, type AuthResponse } from '../apiClient'
import type { MeResponse, ProfileResponse } from '../apiTypes'

export const accountApi = {
  async register(email: string, password: string, displayName?: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/register', {
      email,
      password,
      display_name: displayName,
    })
    return res.data
  },

  async login(email: string, password: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/login', { email, password })
    return res.data
  },

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const res = await client.post<AuthResponse>('/v1/auth/refresh', { refresh_token: refreshToken })
    return res.data
  },

  async me(): Promise<MeResponse> {
    const res = await client.get<MeResponse>('/v1/auth/me')
    return res.data
  },

  async getProfile(): Promise<ProfileResponse> {
    const res = await client.get<ProfileResponse>('/v1/profile')
    return res.data
  },

  async updateProfile(payload: {
    display_name?: string | null
    locale?: string | null
    timezone?: string | null
    theme_id?: string | null
    settings?: Record<string, unknown>
  }): Promise<ProfileResponse> {
    const res = await client.patch<ProfileResponse>('/v1/profile', payload)
    return res.data
  },
}
