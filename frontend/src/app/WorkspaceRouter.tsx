import { Suspense, lazy } from 'react'
import { shallow } from 'zustand/shallow'
import type { AppRoute, StrategyRouteView } from './appRoutes'
import type { WorkspaceTab } from '../lib/userSettings'
import WorkspaceFallback from './WorkspaceFallback'
import AdminAccessDenied from '../components/workspaces/adminWorkspace/AdminAccessDenied'
import { canOpenAdminWorkspace } from '../components/workspaces/adminWorkspace/types'
import { useAuthStore } from '../store/authStore'

const EditorWorkspace = lazy(() => import('../components/workspaces/EditorWorkspace'))
const StrategyHubWorkspace = lazy(
  () => import('../components/workspaces/StrategyHubWorkspace')
)
const ScanWorkspace = lazy(() => import('../components/workspaces/ScanWorkspace'))
const TradingViewLibraryWorkspace = lazy(
  () => import('../components/workspaces/TradingViewLibraryWorkspace')
)
const ImportedScriptsWorkspace = lazy(
  () => import('../components/workspaces/ImportedScriptsWorkspace')
)
const BotsWorkspace = lazy(() => import('../components/workspaces/BotsWorkspace'))
const TelegramWorkspace = lazy(() => import('../components/workspaces/TelegramWorkspace'))
const AdminWorkspace = lazy(() => import('../components/workspaces/AdminWorkspace'))

type WorkspaceRouterProps = {
  activeTab: WorkspaceTab
  route: AppRoute
  routeScriptId: string | null
  navigate: (route: AppRoute) => void
  navigateToStrategy: (scriptId: string | null, view: StrategyRouteView) => void
  navigateToWorkspace: (tab: WorkspaceTab, scriptIdOverride?: string | null) => void
}

export default function WorkspaceRouter({
  activeTab,
  route,
  routeScriptId,
  navigate,
  navigateToStrategy,
  navigateToWorkspace,
}: WorkspaceRouterProps) {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const canOpenAdmin = canOpenAdminWorkspace(
    user ? { id: user.id, isAdmin: user.isAdmin, permissions: user.permissions } : null,
  )

  return (
    <Suspense fallback={<WorkspaceFallback />}>
      {activeTab === 'strategies' && (
        <StrategyHubWorkspace
          selectedScriptId={route.kind === 'strategy' ? route.scriptId : null}
          onOpenStrategy={(scriptId) => navigateToStrategy(scriptId, 'overview')}
          onOpenStudio={(scriptId) => navigateToStrategy(scriptId, 'studio')}
          onOpenScan={(scriptId) => navigateToStrategy(scriptId, 'scan')}
          onOpenBots={(scriptId) => navigateToStrategy(scriptId, 'bots')}
          onOpenLibrary={() => navigate({ kind: 'library' })}
          onDeletedActiveStrategy={() => navigateToStrategy(null, 'overview')}
        />
      )}
      {activeTab === 'studio' && (
        <EditorWorkspace
          onOpenLibrary={() => navigate({ kind: 'library' })}
          onOpenScript={(scriptId) => navigateToStrategy(scriptId, 'studio')}
        />
      )}
      {activeTab === 'scan' && (
        <ScanWorkspace
          scriptId={routeScriptId}
          onSelectScript={(scriptId) => navigateToStrategy(scriptId, 'scan')}
          onOpenStudio={(scriptId) => navigateToStrategy(scriptId ?? routeScriptId, 'studio')}
          onOpenBots={() => navigateToStrategy(routeScriptId, 'bots')}
        />
      )}
      {activeTab === 'library' && (
        <TradingViewLibraryWorkspace onOpenStudio={(scriptId) => navigateToWorkspace('studio', scriptId)} />
      )}
      {activeTab === 'imports' && (
        <ImportedScriptsWorkspace
          onOpenStudio={(scriptId) => navigateToWorkspace('studio', scriptId)}
          onOpenLibrary={() => navigate({ kind: 'library' })}
        />
      )}
      {activeTab === 'bots' && (
        <BotsWorkspace
          scriptId={routeScriptId}
          routeBotId={route.kind === 'bots' ? route.botId : null}
          onRouteBotChange={
            route.kind === 'bots' ? (botId) => navigate({ kind: 'bots', botId }) : undefined
          }
        />
      )}
      {activeTab === 'telegram' && <TelegramWorkspace />}
      {activeTab === 'admin' && (canOpenAdmin ? <AdminWorkspace /> : <AdminAccessDenied />)}
    </Suspense>
  )
}
