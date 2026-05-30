import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import Header from '../components/Header'
import AppEventsController from '../components/AppEventsController'
import NotificationsController from '../components/NotificationsController'
import MarketDataController from '../components/MarketDataController'
import type { SettingsTab } from '../components/SettingsModal'
import AppGlobalErrorToast from '../components/ui/AppGlobalErrorToast'
import WorkspaceAccessDenied from '../components/workspaces/WorkspaceAccessDenied'
import { errorMessageFromUnknown, permissionDeniedMessage } from '../lib/errorMessages'
import { appPermissions, hasPermission } from '../lib/permissions'
import { readUserSettings, type AuxPanel, type WorkspaceTab } from '../lib/userSettings'
import {
  canOpenAuxPanel,
  requiredPermissionForAuxPanel,
  resolveSettingsTab,
} from '../lib/uiAccess'
import {
  canAccessWorkspace,
  firstAccessibleWorkspace,
  workspaceAccessDeniedMessage,
} from '../lib/workspaceAccess'
import {
  routeFromWorkspaceTab,
  scriptIdFromRoute,
  strategyRoute,
  useAppRoute,
} from './appRoutes'
import { useAppStore } from '../store/appStore'
import { useAuthStore } from '../store/authStore'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../lib/scriptCatalog'
import { useResponsiveLayout } from '../lib/responsiveLayout'
import AuxPanelHost from './AuxPanelHost'
import WorkspaceRouter from './WorkspaceRouter'
import { useAuxPanelLayout } from './useAuxPanelLayout'

const SettingsModal = lazy(() => import('../components/SettingsModal'))

const initialUserSettings = readUserSettings()
const initialAppUi = initialUserSettings.appUi

export default function WorkspaceApp() {
  const { globalError, setGlobalError } = useAppStore(
    (state) => ({
      globalError: state.globalError,
      setGlobalError: state.setGlobalError,
    }),
    shallow
  )
  const {
    currentScript,
    setCompileLog,
    setCode,
    setCurrentScript,
    setResult,
    setScriptMetadata,
    setScripts,
  } = useAppStore(
    (state) => ({
      currentScript: state.currentScript,
      setCompileLog: state.setCompileLog,
      setCode: state.setCode,
      setCurrentScript: state.setCurrentScript,
      setResult: state.setResult,
      setScriptMetadata: state.setScriptMetadata,
      setScripts: state.setScripts,
    }),
    shallow
  )
  const {
    activeTab,
    navigate,
    route,
  } = useAppRoute(
    initialAppUi?.activeWorkspace ?? 'strategies',
    initialUserSettings.lastOpenedScriptId ?? null,
  )
  const user = useAuthStore((state) => state.user)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )
  const {
    auxPanel,
    auxPanelWidth,
    beginAuxPanelResize,
    closeAuxPanel,
    toggleAuxPanel,
  } = useAuxPanelLayout({
    activeTab,
    initialAppUi,
  })
  const responsiveLayout = useResponsiveLayout()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>(() =>
    resolveSettingsTab(viewer, 'llm'),
  )
  const [settingsKey, setSettingsKey] = useState(0)

  const routeScriptId = scriptIdFromRoute(route)
  const lastStudioRouteScriptIdRef = useRef<string | null>(null)
  const activeWorkspaceAccessible = canAccessWorkspace(viewer, activeTab)
  const fallbackWorkspace = firstAccessibleWorkspace(viewer)
  const canLoadMarketData = hasPermission(viewer, appPermissions.marketData.read)
  const visibleAuxPanel = auxPanel && canOpenAuxPanel(viewer, auxPanel) ? auxPanel : null

  const openSettings = (tab: SettingsTab = 'llm') => {
    setSettingsInitialTab(resolveSettingsTab(viewer, tab))
    setSettingsOpen(true)
  }

  const toggleAllowedAuxPanel = (panel: NonNullable<AuxPanel>) => {
    if (!canOpenAuxPanel(viewer, panel)) {
      closeAuxPanel()
      setGlobalError(permissionDeniedMessage(requiredPermissionForAuxPanel(panel)))
      return
    }
    toggleAuxPanel(panel)
  }

  const navigateToWorkspace = (tab: WorkspaceTab, scriptIdOverride?: string | null) => {
    if (!canAccessWorkspace(viewer, tab)) {
      setGlobalError(workspaceAccessDeniedMessage(tab))
      return
    }
    const latestCurrentScriptId = useAppStore.getState().currentScript?.id ?? null
    navigate(
      routeFromWorkspaceTab(
        tab,
        route,
        scriptIdOverride ?? routeScriptId ?? latestCurrentScriptId ?? currentScript?.id ?? null,
      ),
    )
  }

  const navigateToStrategy = (
    scriptId: string | null,
    view: 'overview' | 'studio' | 'scan' | 'bots',
  ) => {
    const targetWorkspace = view === 'overview' ? 'strategies' : view
    if (!canAccessWorkspace(viewer, targetWorkspace)) {
      setGlobalError(workspaceAccessDeniedMessage(targetWorkspace))
      return
    }
    navigate(strategyRoute(scriptId, view))
  }

  useEffect(() => {
    if (activeWorkspaceAccessible) return
    if (!fallbackWorkspace) return

    setGlobalError(workspaceAccessDeniedMessage(activeTab))
    const latestCurrentScriptId = useAppStore.getState().currentScript?.id ?? null
    navigate(
      routeFromWorkspaceTab(
        fallbackWorkspace,
        route,
        routeScriptId ?? latestCurrentScriptId ?? currentScript?.id ?? null,
      ),
      { replace: true },
    )
  }, [
    activeTab,
    activeWorkspaceAccessible,
    currentScript?.id,
    fallbackWorkspace,
    navigate,
    route,
    routeScriptId,
    setGlobalError,
  ])

  useEffect(() => {
    if (!activeWorkspaceAccessible) return
    if (route.kind !== 'strategy' || route.view !== 'studio' || !route.scriptId) return
    if (lastStudioRouteScriptIdRef.current !== route.scriptId) {
      lastStudioRouteScriptIdRef.current = route.scriptId
      setCompileLog([])
      setResult(null)
      setScriptMetadata(null)
    }
    if (
      currentScript?.id === route.scriptId &&
      typeof currentScript.code === 'string' &&
      currentScript.code.length > 0
    ) {
      return
    }

    let cancelled = false
    void loadScript(route.scriptId)
      .then((script) => {
        if (cancelled) return
        setScripts(toScriptListItems(upsertCachedScript(script)))
        setCurrentScript(toScriptListItem(script))
        setCode(script.code)
      })
      .catch((err) => {
        if (!cancelled) {
          setGlobalError(errorMessageFromUnknown(err, 'Failed to open strategy'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [
    activeWorkspaceAccessible,
    currentScript?.code,
    currentScript?.id,
    route,
    setCode,
    setCompileLog,
    setCurrentScript,
    setGlobalError,
    setResult,
    setScriptMetadata,
    setScripts,
  ])

  useEffect(() => {
    if (!auxPanel) return
    if (canOpenAuxPanel(viewer, auxPanel)) return
    closeAuxPanel()
  }, [auxPanel, closeAuxPanel, viewer])

  return (
    <div
      className="app-shell flex h-[100dvh] min-h-[100dvh] flex-col text-foreground"
      data-aux-panel-open={visibleAuxPanel ? 'true' : 'false'}
      data-responsive-mode={responsiveLayout.mode}
    >
      <Header
        activeTab={activeTab}
        onTabChange={navigateToWorkspace}
        auxPanel={visibleAuxPanel}
        onToggleNotificationsPanel={() => toggleAllowedAuxPanel('notifications')}
        onToggleAiPanel={() => toggleAllowedAuxPanel('ai')}
        onToggleMonitorPanel={() => toggleAllowedAuxPanel('monitor')}
        onOpenSettings={() => openSettings('llm')}
      />
      <AppGlobalErrorToast message={globalError} onClose={() => setGlobalError(null)} />
      {activeWorkspaceAccessible &&
        canLoadMarketData &&
        activeTab !== 'bots' &&
        activeTab !== 'telegram' &&
        activeTab !== 'admin' && (
        <MarketDataController />
      )}
      <NotificationsController />
      <AppEventsController />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeWorkspaceAccessible ? (
            <WorkspaceRouter
              activeTab={activeTab}
              route={route}
              routeScriptId={routeScriptId}
              navigate={navigate}
              navigateToStrategy={navigateToStrategy}
              navigateToWorkspace={navigateToWorkspace}
            />
          ) : (
            <WorkspaceAccessDenied
              activeTab={activeTab}
              fallbackTab={fallbackWorkspace}
              onOpenFallback={navigateToWorkspace}
            />
          )}
        </div>
        {visibleAuxPanel && (
          <AuxPanelHost
            auxPanel={visibleAuxPanel}
            mode={responsiveLayout.shouldUseOverlayPanels ? 'overlay' : 'docked'}
            panelWidth={auxPanelWidth}
            settingsRevision={settingsKey}
            onClose={closeAuxPanel}
            onOpenSettings={openSettings}
            onStartResize={beginAuxPanelResize}
          />
        )}
      </div>

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            initialTab={settingsInitialTab}
            onClose={() => {
              setSettingsOpen(false)
              setSettingsKey((k: number) => k + 1)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}
