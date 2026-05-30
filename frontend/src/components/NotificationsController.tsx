import { useEffect, useMemo } from 'react'
import { canReadNotifications } from '../lib/uiAccess'
import { shallow } from 'zustand/shallow'
import { useAuthStore } from '../store/authStore'
import { useNotificationsStore } from '../store/notificationsStore'

export default function NotificationsController() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const { initialize, reset } = useNotificationsStore(
    (state) => ({
      initialize: state.initialize,
      reset: state.reset,
    }),
    shallow
  )
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )

  useEffect(() => {
    if (!canReadNotifications(viewer)) {
      reset()
      return
    }
    void initialize()
  }, [initialize, reset, viewer])

  return null
}
