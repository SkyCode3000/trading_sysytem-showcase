import { useEffect } from 'react'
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

  useEffect(() => {
    if (!user) {
      reset()
      return
    }
    void initialize()
  }, [user, initialize, reset])

  return null
}
