import { useCallback, useEffect, useMemo, useState } from 'react'
import { updateUserSettings, type WorkspaceTab } from '../lib/userSettings'

export type StrategyRouteView = 'overview' | 'studio' | 'scan' | 'bots'

export type AppRoute =
  | {
      kind: 'strategy'
      scriptId: string | null
      view: StrategyRouteView
    }
  | {
      kind: 'library'
    }
  | {
      kind: 'imports'
    }
  | {
      kind: 'bots'
      botId: string | null
    }
  | {
      kind: 'telegram'
    }
  | {
      kind: 'admin'
    }

const safeDecode = (value: string | undefined): string | null => {
  if (!value) return null
  try {
    const decoded = decodeURIComponent(value).trim()
    return decoded.length > 0 ? decoded : null
  } catch {
    return null
  }
}

const cleanSegments = (pathname: string) =>
  pathname
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)

export const workspaceTabFromRoute = (route: AppRoute): WorkspaceTab => {
  if (route.kind === 'library') return 'library'
  if (route.kind === 'imports') return 'imports'
  if (route.kind === 'bots') return 'bots'
  if (route.kind === 'telegram') return 'telegram'
  if (route.kind === 'admin') return 'admin'
  if (route.view === 'studio') return 'studio'
  if (route.view === 'scan') return 'scan'
  if (route.view === 'bots') return 'bots'
  return 'strategies'
}

export const scriptIdFromRoute = (route: AppRoute): string | null =>
  route.kind === 'strategy' ? route.scriptId : null

export const routeFromWorkspaceTab = (
  tab: WorkspaceTab,
  currentRoute: AppRoute,
  fallbackScriptId: string | null = null,
): AppRoute => {
  const scriptId = scriptIdFromRoute(currentRoute) ?? fallbackScriptId
  if (tab === 'library') return { kind: 'library' }
  if (tab === 'imports') return { kind: 'imports' }
  if (tab === 'telegram') return { kind: 'telegram' }
  if (tab === 'admin') return { kind: 'admin' }
  if (tab === 'bots') {
    return scriptId
      ? { kind: 'strategy', scriptId, view: 'bots' }
      : { kind: 'bots', botId: null }
  }
  if (tab === 'studio') {
    return { kind: 'strategy', scriptId, view: 'studio' }
  }
  if (tab === 'scan') {
    return { kind: 'strategy', scriptId, view: 'scan' }
  }
  return { kind: 'strategy', scriptId, view: 'overview' }
}

export const strategyRoute = (
  scriptId: string | null,
  view: StrategyRouteView = 'overview',
): AppRoute => ({
  kind: 'strategy',
  scriptId,
  view,
})

export const routePath = (route: AppRoute): string => {
  if (route.kind === 'library') return '/library'
  if (route.kind === 'imports') return '/imports'
  if (route.kind === 'telegram') return '/telegram'
  if (route.kind === 'admin') return '/admin'
  if (route.kind === 'bots') {
    return route.botId ? `/bots/${encodeURIComponent(route.botId)}` : '/bots'
  }

  if (!route.scriptId) {
    if (route.view === 'studio') return '/studio'
    if (route.view === 'scan') return '/scan'
    if (route.view === 'bots') return '/bots'
    return '/strategies'
  }

  const base = `/strategies/${encodeURIComponent(route.scriptId)}`
  return route.view === 'overview' ? base : `${base}/${route.view}`
}

export const parseAppRoute = (
  pathname: string,
  fallbackWorkspace: WorkspaceTab = 'strategies',
  fallbackScriptId: string | null = null,
): AppRoute => {
  const segments = cleanSegments(pathname)
  const [root, first, second] = segments

  if (!root) {
    return routeFromWorkspaceTab(fallbackWorkspace, strategyRoute(fallbackScriptId), fallbackScriptId)
  }

  if (root === 'strategies' || root === 'strategy' || root === 'lab') {
    const scriptId = safeDecode(first)
    const view =
      second === 'studio' || second === 'scan' || second === 'bots'
        ? second
        : 'overview'
    return strategyRoute(scriptId, view)
  }

  if (root === 'studio' || root === 'editor') {
    return strategyRoute(fallbackScriptId, 'studio')
  }

  if (root === 'scan' || root === 'optimizer') {
    return strategyRoute(fallbackScriptId, 'scan')
  }

  if (root === 'bots') {
    return { kind: 'bots', botId: safeDecode(first) }
  }

  if (root === 'telegram') {
    return { kind: 'telegram' }
  }

  if (root === 'admin' || root === 'users') {
    return { kind: 'admin' }
  }

  if (root === 'library' || root === 'import') {
    return { kind: 'library' }
  }

  if (root === 'imports') {
    return { kind: 'imports' }
  }

  return strategyRoute(fallbackScriptId)
}

type NavigateOptions = {
  replace?: boolean
}

export const useAppRoute = (
  fallbackWorkspace: WorkspaceTab,
  fallbackScriptId: string | null,
) => {
  const [route, setRoute] = useState<AppRoute>(() =>
    parseAppRoute(window.location.pathname, fallbackWorkspace, fallbackScriptId),
  )

  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseAppRoute(window.location.pathname, fallbackWorkspace, fallbackScriptId))
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [fallbackScriptId, fallbackWorkspace])

  const navigate = useCallback((nextRoute: AppRoute, options: NavigateOptions = {}) => {
    const nextPath = routePath(nextRoute)
    if (window.location.pathname !== nextPath) {
      const method = options.replace ? 'replaceState' : 'pushState'
      window.history[method]({}, '', nextPath)
    }
    setRoute(nextRoute)
    updateUserSettings({
      appUi: {
        activeWorkspace: workspaceTabFromRoute(nextRoute),
      },
    })
  }, [])

  const activeTab = useMemo(() => workspaceTabFromRoute(route), [route])

  return {
    activeTab,
    navigate,
    route,
  }
}
