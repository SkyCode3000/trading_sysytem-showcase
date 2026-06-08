import { Suspense, lazy, useEffect } from 'react'
import { shallow } from 'zustand/shallow'
import AppBootScreen from './app/AppBootScreen'
import VisualTestApp from './app/VisualTestApp'
import WorkspaceApp from './app/WorkspaceApp'
import WorkspaceFallback from './app/WorkspaceFallback'
import { isAuthOnlyFrontendPort } from './app/frontendVariant'
import {
  loginPath,
  publicSitePath,
  registerPath,
  useRootRoute,
  workspaceHomePath,
} from './app/rootRoutes'
import { useI18n } from './i18n'
import { preloadSymbolSearchData } from './lib/marketMetadata'
import { useAuthStore } from './store/authStore'
import { useThemeStore } from './store/themeStore'

const AuthScreen = lazy(() => import('./components/AuthScreen'))
const MarketingLanding = lazy(() => import('./landing/MarketingLanding'))

function App() {
  const { t } = useI18n()
  const { isReady, user, initialize } = useAuthStore(
    (state) => ({
      isReady: state.isReady,
      user: state.user,
      initialize: state.initialize,
    }),
    shallow
  )
  const { initialize: initializeTheme } = useThemeStore(
    (state) => ({ initialize: state.initialize }),
    shallow
  )
  const { route, navigateToPath } = useRootRoute()
  const params = new URLSearchParams(window.location.search)
  const isVisualTestMode = params.get('visualtest') === '1'
  const isMarketingPreviewMode = params.get('marketingPreview') === '1'
  const isBootstrapRoute = route.kind === 'auth' && route.mode === 'bootstrap'
  const isAuthOnlyFrontend = isAuthOnlyFrontendPort()

  useEffect(() => {
    initialize()
  }, [initialize])

  useEffect(() => {
    if (!user) return
    initializeTheme()
    void preloadSymbolSearchData()
  }, [user, initializeTheme])

  useEffect(() => {
    if (
      isReady &&
      user &&
      ((route.kind === 'auth' && !isBootstrapRoute) ||
        (isAuthOnlyFrontend && !isMarketingPreviewMode && route.kind === 'marketing'))
    ) {
      navigateToPath(workspaceHomePath, { replace: true })
    }
  }, [isAuthOnlyFrontend, isBootstrapRoute, isMarketingPreviewMode, isReady, navigateToPath, route.kind, user])

  if (isVisualTestMode) {
    return <VisualTestApp />
  }

  if (!isReady) {
    return <AppBootScreen />
  }

  if (route.kind === 'marketing') {
    if (isAuthOnlyFrontend && !isMarketingPreviewMode) {
      if (user) {
        return (
          <AppBootScreen
            eyebrow={t('boot.openingEyebrow')}
            title={t('boot.openingTitle')}
            copy={t('boot.openingCopy')}
          />
        )
      }

      return (
        <Suspense fallback={<WorkspaceFallback />}>
          <AuthScreen
            initialMode="login"
            onAuthSuccess={() => navigateToPath(workspaceHomePath, { replace: true })}
            onModeChange={(mode) =>
              navigateToPath(mode === 'register' ? registerPath : loginPath, { replace: true })
            }
          />
        </Suspense>
      )
    }

    return (
      <Suspense fallback={<WorkspaceFallback />}>
        <MarketingLanding
          isAuthenticated={Boolean(user)}
          onOpenWorkspace={() => navigateToPath(workspaceHomePath)}
          onSignIn={() => navigateToPath(loginPath)}
        />
      </Suspense>
    )
  }

  if (route.kind === 'auth') {
    if (user && !isBootstrapRoute) {
      return (
        <AppBootScreen
          eyebrow={t('boot.openingEyebrow')}
          title={t('boot.openingTitle')}
          copy={t('boot.openingCopy')}
        />
      )
    }

    return (
      <Suspense fallback={<WorkspaceFallback />}>
        <AuthScreen
          initialMode={route.mode}
          onBack={isAuthOnlyFrontend ? undefined : () => navigateToPath(publicSitePath)}
          onAuthSuccess={() => navigateToPath(workspaceHomePath, { replace: true })}
          onModeChange={(mode) =>
            navigateToPath(mode === 'register' ? registerPath : loginPath, { replace: true })
          }
        />
      </Suspense>
    )
  }

  if (!user) {
    return (
      <Suspense fallback={<WorkspaceFallback />}>
        <AuthScreen
          initialMode="login"
          onBack={isAuthOnlyFrontend ? undefined : () => navigateToPath(publicSitePath)}
          onAuthSuccess={() => navigateToPath(workspaceHomePath, { replace: true })}
        />
      </Suspense>
    )
  }

  return <WorkspaceApp />
}

export default App
