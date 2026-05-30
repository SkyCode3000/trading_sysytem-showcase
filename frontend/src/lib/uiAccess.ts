import type { SettingsTab } from '../components/settings/settingsModalConfig'
import {
  appPermissions,
  hasAnyPermission,
  hasPermission,
  type PermissionViewer,
} from './permissions'
import type { AuxPanel } from './userSettings'

export const auxPanelRequiredPermissions: Record<NonNullable<AuxPanel>, string> = {
  ai: appPermissions.ai.use,
  monitor: appPermissions.system.read,
  notifications: appPermissions.notifications.read,
}

export const requiredPermissionForAuxPanel = (panel: NonNullable<AuxPanel>) =>
  auxPanelRequiredPermissions[panel]

export const canOpenAuxPanel = (viewer: PermissionViewer, panel: NonNullable<AuxPanel>) =>
  hasPermission(viewer, requiredPermissionForAuxPanel(panel))

export const canReadNotifications = (viewer: PermissionViewer) =>
  hasPermission(viewer, appPermissions.notifications.read)

export const canManageNotifications = (viewer: PermissionViewer) =>
  hasPermission(viewer, appPermissions.notifications.manage)

export const canReadDelivery = (viewer: PermissionViewer) =>
  hasPermission(viewer, appPermissions.delivery.read)

export const canManageTelegramAutomation = (viewer: PermissionViewer) =>
  hasAnyPermission(viewer, [appPermissions.telegram.manage, appPermissions.telegram.control])

export const canChangeTheme = (viewer: PermissionViewer) =>
  hasPermission(viewer, appPermissions.profile.update)

export const canOpenSettingsTab = (viewer: PermissionViewer, tab: SettingsTab) => {
  switch (tab) {
    case 'llm':
      return hasPermission(viewer, appPermissions.ai.use)
    case 'account':
    case 'appearance':
    case 'about':
      return true
    default:
      return false
  }
}

export const resolveSettingsTab = (viewer: PermissionViewer, preferred: SettingsTab) => {
  if (canOpenSettingsTab(viewer, preferred)) return preferred
  if (canOpenSettingsTab(viewer, 'account')) return 'account'
  if (canOpenSettingsTab(viewer, 'appearance')) return 'appearance'
  return 'about'
}
