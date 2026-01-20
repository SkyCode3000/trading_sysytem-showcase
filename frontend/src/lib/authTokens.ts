const ACCESS_KEY = 'pine_access_token'
const REFRESH_KEY = 'pine_refresh_token'

export const authTokens = {
  getAccessToken(): string | null {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(ACCESS_KEY)
  },

  getRefreshToken(): string | null {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(REFRESH_KEY)
  },

  setTokens(accessToken: string, refreshToken: string) {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(ACCESS_KEY, accessToken)
    window.localStorage.setItem(REFRESH_KEY, refreshToken)
  },

  clear() {
    if (typeof window === 'undefined') return
    window.localStorage.removeItem(ACCESS_KEY)
    window.localStorage.removeItem(REFRESH_KEY)
  },
}
