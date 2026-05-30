import { useCallback, useEffect, useState } from 'react'

export type RootRoute =
  | {
      kind: 'marketing'
    }
  | {
      kind: 'auth'
      mode:
        | 'login'
        | 'register'
        | 'bootstrap'
        | 'acceptInvite'
        | 'forgotPassword'
        | 'resetPassword'
        | 'verifyEmail'
    }
  | {
      kind: 'workspace'
    }

type NavigateOptions = {
  replace?: boolean
}

const marketingRoots = new Set(['', 'site', 'home'])
const loginRoots = new Set(['login', 'signin', 'auth'])

const firstPathSegment = (pathname: string) =>
  pathname
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)[0] ?? ''

export const publicSitePath = '/'
export const loginPath = '/login'
export const registerPath = '/register'
export const setupPath = '/setup'
export const workspaceHomePath = '/strategies'

export const parseRootRoute = (pathname: string): RootRoute => {
  const root = firstPathSegment(pathname).toLowerCase()

  if (marketingRoots.has(root)) {
    return { kind: 'marketing' }
  }

  if (root === 'register') {
    return { kind: 'auth', mode: 'register' }
  }

  if (root === 'setup' || root === 'bootstrap') {
    return { kind: 'auth', mode: 'bootstrap' }
  }

  if (root === 'accept-invite') {
    return { kind: 'auth', mode: 'acceptInvite' }
  }

  if (root === 'forgot-password') {
    return { kind: 'auth', mode: 'forgotPassword' }
  }

  if (root === 'reset-password') {
    return { kind: 'auth', mode: 'resetPassword' }
  }

  if (root === 'verify-email') {
    return { kind: 'auth', mode: 'verifyEmail' }
  }

  if (loginRoots.has(root)) {
    return { kind: 'auth', mode: 'login' }
  }

  return { kind: 'workspace' }
}

export const useRootRoute = () => {
  const [route, setRoute] = useState<RootRoute>(() => parseRootRoute(window.location.pathname))

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRootRoute(window.location.pathname))
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateToPath = useCallback((path: string, options: NavigateOptions = {}) => {
    if (window.location.pathname !== path) {
      const method = options.replace ? 'replaceState' : 'pushState'
      window.history[method]({}, '', path)
    }
    setRoute(parseRootRoute(path))
  }, [])

  return {
    navigateToPath,
    route,
  }
}
