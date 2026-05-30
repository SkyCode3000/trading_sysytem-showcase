import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  updateUserSettings,
  type AuxPanel,
  type UserSettings,
  type WorkspaceTab,
} from '../lib/userSettings'

const MIN_AUX_PANEL_WIDTH = 520
const MAX_AUX_PANEL_WIDTH = 820

const clampAuxPanelWidth = (value: number | undefined, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(MIN_AUX_PANEL_WIDTH, Math.min(MAX_AUX_PANEL_WIDTH, value))
    : fallback

type UseAuxPanelLayoutArgs = {
  activeTab: WorkspaceTab
  initialAppUi: UserSettings['appUi'] | undefined
}

export const useAuxPanelLayout = ({
  activeTab,
  initialAppUi,
}: UseAuxPanelLayoutArgs) => {
  const [auxPanel, setAuxPanel] = useState<AuxPanel>(() => initialAppUi?.auxPanel ?? null)
  const [aiPanelWidth, setAiPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.aiPanelWidth, 640)
  )
  const [monitorPanelWidth, setMonitorPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.monitorPanelWidth, 660)
  )
  const [notificationsPanelWidth, setNotificationsPanelWidth] = useState(() =>
    clampAuxPanelWidth(initialAppUi?.notificationsPanelWidth, 580)
  )
  const isDragging = useRef(false)
  const rafId = useRef<number | null>(null)
  const stopResizeRef = useRef<(() => void) | null>(null)

  const auxPanelWidth = useMemo(() => {
    if (auxPanel === 'monitor') return monitorPanelWidth
    if (auxPanel === 'notifications') return notificationsPanelWidth
    return aiPanelWidth
  }, [aiPanelWidth, auxPanel, monitorPanelWidth, notificationsPanelWidth])

  const toggleAuxPanel = useCallback((panel: NonNullable<AuxPanel>) => {
    setAuxPanel((current) => (current === panel ? null : panel))
  }, [])

  const closeAuxPanel = useCallback(() => {
    setAuxPanel(null)
  }, [])

  const setActivePanelWidth = useCallback((width: number, panel: NonNullable<AuxPanel>) => {
    if (panel === 'monitor') {
      setMonitorPanelWidth(width)
    } else if (panel === 'notifications') {
      setNotificationsPanelWidth(width)
    } else {
      setAiPanelWidth(width)
    }
  }, [])

  const beginAuxPanelResize = useCallback(() => {
    if (!auxPanel) return
    stopResizeRef.current?.()

    isDragging.current = true
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const resizingPanel = auxPanel

    const handleMove = (event: MouseEvent) => {
      if (!isDragging.current) return
      const width = Math.max(
        MIN_AUX_PANEL_WIDTH,
        Math.min(MAX_AUX_PANEL_WIDTH, window.innerWidth - event.clientX),
      )
      if (rafId.current !== null) cancelAnimationFrame(rafId.current)
      rafId.current = requestAnimationFrame(() => {
        setActivePanelWidth(width, resizingPanel)
        rafId.current = null
      })
    }

    const stopResize = () => {
      isDragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      document.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseup', stopResize)
      stopResizeRef.current = null
    }

    document.addEventListener('mousemove', handleMove)
    document.addEventListener('mouseup', stopResize)
    stopResizeRef.current = stopResize
  }, [auxPanel, setActivePanelWidth])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      updateUserSettings({
        appUi: {
          activeWorkspace: activeTab,
          auxPanel,
          aiPanelWidth,
          monitorPanelWidth,
          notificationsPanelWidth,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [activeTab, aiPanelWidth, auxPanel, monitorPanelWidth, notificationsPanelWidth])

  useEffect(
    () => () => {
      stopResizeRef.current?.()
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current)
      }
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    },
    [],
  )

  return {
    auxPanel,
    auxPanelWidth,
    beginAuxPanelResize,
    closeAuxPanel,
    toggleAuxPanel,
  }
}
