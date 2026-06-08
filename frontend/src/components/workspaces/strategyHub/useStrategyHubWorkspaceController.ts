import { useCallback, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../../i18n'
import { api } from '../../../lib/api'
import { permissionDeniedMessage } from '../../../lib/errorMessages'
import { appPermissions, hasPermission } from '../../../lib/permissions'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import { useGlobalErrorBridge } from '../../../lib/useGlobalErrorBridge'
import { canAccessWorkspace } from '../../../lib/workspaceAccess'
import { useAppStore } from '../../../store/appStore'
import { useAuthStore } from '../../../store/authStore'
import { removeWorkspaceSmartRun } from './strategyHubWorkspaceSmartRuns'
import { persistWorkspaceSmartRuns } from './strategyWorkspaceSettings'
import { useStrategyHubSmartRunsController } from './useStrategyHubSmartRunsController'
import { useStrategyHubWorkspaceCatalog } from './useStrategyHubWorkspaceCatalog'

type StrategyHubWorkspaceControllerOptions = {
  selectedScriptId?: string | null
  onDeletedActiveStrategy: () => void
  onOpenLibrary: () => void
}

export function useStrategyHubWorkspaceController({
  selectedScriptId,
  onDeletedActiveStrategy,
  onOpenLibrary,
}: StrategyHubWorkspaceControllerOptions) {
  const { t } = useI18n()
  const { cachedScripts, setScripts } = useAppStore(
    (state) => ({
      cachedScripts: state.scripts,
      setScripts: state.setScripts,
    }),
    shallow,
  )
  const user = useAuthStore((state) => state.user)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )
  const [isOpenStrategyModalOpen, setIsOpenStrategyModalOpen] = useState(false)
  const [passportArtifactScript, setPassportArtifactScript] =
    useState<SavedScriptListItem | null>(null)
  const [deletingScriptIds, setDeletingScriptIds] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const canOpenStudio = canAccessWorkspace(viewer, 'studio')
  const canOpenScan = canAccessWorkspace(viewer, 'scan')
  const canCreateBot =
    canAccessWorkspace(viewer, 'bots') && hasPermission(viewer, appPermissions.bot.write)
  const canDeleteStrategy = hasPermission(viewer, appPermissions.strategy.delete)
  const canOpenLibraryWorkspace = canAccessWorkspace(viewer, 'library')
  const canRunSmartCheck = hasPermission(viewer, appPermissions.strategy.certify)
  const {
    activeScriptId,
    isLoading,
    isRefreshingStatus,
    loadWorkspace,
    query,
    scripts,
    setQuery,
    setSnapshotErrors,
    setSnapshots,
    setWorkspaceScripts,
    snapshotErrors,
    snapshots,
    summary,
    visibleScripts,
    workspaceScripts,
  } = useStrategyHubWorkspaceCatalog({
    cachedScripts,
    selectedScriptId,
    setError,
    setScripts,
  })
  const { handleSmartRun, setSmartRuns, smartRuns } = useStrategyHubSmartRunsController({
    canRunSmartCheck,
    setError,
    setSnapshots,
    workspaceScripts,
  })

  useGlobalErrorBridge(error, () => setError(null))

  const openStrategyImport = useCallback(() => {
    if (canOpenLibraryWorkspace) {
      onOpenLibrary()
      return
    }
    setIsOpenStrategyModalOpen(true)
  }, [canOpenLibraryWorkspace, onOpenLibrary])

  const closeStrategyModal = useCallback(() => {
    setIsOpenStrategyModalOpen(false)
  }, [])

  const openPassportArtifact = useCallback((script: SavedScriptListItem) => {
    setPassportArtifactScript(script)
  }, [])

  const closePassportArtifact = useCallback(() => {
    setPassportArtifactScript(null)
  }, [])

  const deleteFromWorkspace = useCallback(
    async (script: SavedScriptListItem) => {
      if (!canDeleteStrategy) {
        setError(permissionDeniedMessage(appPermissions.strategy.delete))
        return
      }
      const confirmed = window.confirm(
        t('strategyHub.deleteConfirm', { name: script.name }),
      )
      if (!confirmed) return

      setError(null)
      setDeletingScriptIds((current) => new Set(current).add(script.id))
      try {
        await api.deleteScript(script.id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete workspace strategy')
        return
      } finally {
        setDeletingScriptIds((current) => {
          const next = new Set(current)
          next.delete(script.id)
          return next
        })
      }

      const nextScripts = scripts.filter((item) => item.id !== script.id)
      setWorkspaceScripts(nextScripts)
      setScripts(nextScripts)
      setSnapshots((current) => {
        const next = { ...current }
        delete next[script.id]
        return next
      })
      setSnapshotErrors((current) => {
        const next = { ...current }
        delete next[script.id]
        return next
      })
      setSmartRuns((current) => {
        const next = removeWorkspaceSmartRun(current, script.id)
        persistWorkspaceSmartRuns(next)
        return next
      })
      if (selectedScriptId === script.id) {
        onDeletedActiveStrategy()
      }
      if (passportArtifactScript?.id === script.id) {
        setPassportArtifactScript(null)
      }
    },
    [
      canDeleteStrategy,
      onDeletedActiveStrategy,
      passportArtifactScript?.id,
      scripts,
      selectedScriptId,
      setScripts,
      setSmartRuns,
      setSnapshotErrors,
      setSnapshots,
      setWorkspaceScripts,
      t,
    ],
  )

  return {
    activeScriptId,
    canCreateBot,
    canDeleteStrategy,
    canOpenLibraryWorkspace,
    canOpenScan,
    canOpenStudio,
    canRunSmartCheck,
    closePassportArtifact,
    closeStrategyModal,
    deletingScriptIds,
    deleteFromWorkspace,
    handleSmartRun,
    isLoading,
    isOpenStrategyModalOpen,
    isRefreshingStatus,
    loadWorkspace,
    openPassportArtifact,
    openStrategyImport,
    passportArtifactScript,
    query,
    scripts,
    setQuery,
    smartRuns,
    snapshotErrors,
    snapshots,
    summary,
    visibleScripts,
    workspaceScripts,
  }
}
