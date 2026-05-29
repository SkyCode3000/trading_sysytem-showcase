import { useCallback, useEffect, useRef, useState } from 'react'
import { RESPONSIVE_BREAKPOINTS } from '../../../lib/responsiveLayout'
import { readUserSettings, updateUserSettings } from '../../../lib/userSettings'

const MOBILE_INSPECTOR_BREAKPOINT = RESPONSIVE_BREAKPOINTS.desktop
const COMPACT_WORKSPACE_BREAKPOINT = RESPONSIVE_BREAKPOINTS.tablet

const getMaxBottomHeight = () => {
  if (typeof window === 'undefined') return 520
  return Math.max(360, window.innerHeight - 170)
}

const initialEditorWorkspaceSettings = readUserSettings().editorWorkspace

const clampEditorWidth = (value: number) => Math.max(520, Math.min(1200, value))
const clampSettingsWidth = (value: number) => Math.max(420, Math.min(520, value))
const clampBottomHeight = (value: number) => Math.max(240, Math.min(getMaxBottomHeight(), value))
const clampConsoleHeight = (value: number) => Math.max(132, Math.min(280, value))

const getDefaultEditorWidth = () => {
  if (typeof window === 'undefined') return 640
  const widthForChartFirstLayout = Math.round(window.innerWidth * 0.34)
  return clampEditorWidth(Math.max(600, Math.min(760, widthForChartFirstLayout)))
}

export default function useEditorWorkspaceLayout() {
  const [editorWidth, setEditorWidth] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.editorWidth === 'number') {
      return clampEditorWidth(initialEditorWorkspaceSettings.editorWidth)
    }
    return getDefaultEditorWidth()
  })
  const [settingsWidth, setSettingsWidth] = useState(() =>
    typeof initialEditorWorkspaceSettings?.settingsWidth === 'number'
      ? clampSettingsWidth(initialEditorWorkspaceSettings.settingsWidth)
      : 460
  )
  const [bottomHeight, setBottomHeight] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.bottomHeight === 'number') {
      return clampBottomHeight(initialEditorWorkspaceSettings.bottomHeight)
    }
    if (typeof window === 'undefined') return 300
    const base = Math.round((window.innerHeight - 44) / 2.45)
    return clampBottomHeight(base)
  })
  const [consoleHeight, setConsoleHeight] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.consoleHeight === 'number') {
      return clampConsoleHeight(initialEditorWorkspaceSettings.consoleHeight)
    }
    if (typeof window === 'undefined') return 188
    return clampConsoleHeight(Math.round(window.innerHeight * 0.18))
  })
  const [isConsoleVisible, setIsConsoleVisible] = useState(
    () => initialEditorWorkspaceSettings?.isConsoleVisible ?? true
  )
  const [isInspectorCollapsedPreference, setIsInspectorCollapsedPreference] = useState(
    () => initialEditorWorkspaceSettings?.isInspectorCollapsed ?? false
  )
  const [isInspectorForcedCollapsed, setIsInspectorForcedCollapsed] = useState(false)
  const [isCompactWorkspace, setIsCompactWorkspace] = useState(() =>
    typeof window === 'undefined' ? false : window.innerWidth <= COMPACT_WORKSPACE_BREAKPOINT
  )
  const isDraggingEditor = useRef(false)
  const isDraggingSettings = useRef(false)
  const isDraggingBottom = useRef(false)
  const isDraggingConsole = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingSizesRef = useRef<{
    editorWidth?: number
    settingsWidth?: number
    bottomHeight?: number
    consoleHeight?: number
  }>({})
  const isInspectorCollapsed = isInspectorCollapsedPreference || isInspectorForcedCollapsed

  const scheduleSizeUpdate = useCallback((updates: Partial<typeof pendingSizesRef.current>) => {
    pendingSizesRef.current = { ...pendingSizesRef.current, ...updates }
    if (rafRef.current !== null) return
    rafRef.current = window.requestAnimationFrame(() => {
      const pending = pendingSizesRef.current
      pendingSizesRef.current = {}
      if (pending.editorWidth !== undefined) setEditorWidth(pending.editorWidth)
      if (pending.settingsWidth !== undefined) setSettingsWidth(pending.settingsWidth)
      if (pending.bottomHeight !== undefined) setBottomHeight(pending.bottomHeight)
      if (pending.consoleHeight !== undefined) setConsoleHeight(pending.consoleHeight)
      rafRef.current = null
    })
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const syncInspectorLayout = () => {
      const compact = window.innerWidth <= COMPACT_WORKSPACE_BREAKPOINT
      setIsCompactWorkspace(compact)
      setIsInspectorForcedCollapsed(compact || window.innerWidth <= MOBILE_INSPECTOR_BREAKPOINT)
      setEditorWidth((prev) => clampEditorWidth(prev))
      setSettingsWidth((prev) => clampSettingsWidth(prev))
      setBottomHeight((prev) => clampBottomHeight(prev))
      setConsoleHeight((prev) => clampConsoleHeight(prev))
    }

    syncInspectorLayout()
    window.addEventListener('resize', syncInspectorLayout)
    return () => window.removeEventListener('resize', syncInspectorLayout)
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 's'
      ) {
        return
      }
      event.preventDefault()
      setIsInspectorCollapsedPreference((prev) => !prev)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      updateUserSettings({
        editorWorkspace: {
          editorWidth,
          settingsWidth,
          bottomHeight,
          consoleHeight,
          isConsoleVisible,
          isInspectorCollapsed: isInspectorCollapsedPreference,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [
    bottomHeight,
    consoleHeight,
    editorWidth,
    isConsoleVisible,
    isInspectorCollapsedPreference,
    settingsWidth,
  ])

  const handleMouseMove = useCallback(
    (event: MouseEvent) => {
      if (isDraggingEditor.current) {
        scheduleSizeUpdate({ editorWidth: clampEditorWidth(event.clientX - 16) })
      }
      if (isDraggingSettings.current) {
        scheduleSizeUpdate({
          settingsWidth: clampSettingsWidth(window.innerWidth - event.clientX - 16),
        })
      }
      if (isDraggingBottom.current) {
        const newHeight = window.innerHeight - event.clientY - 28
        scheduleSizeUpdate({
          bottomHeight: clampBottomHeight(newHeight),
        })
      }
      if (isDraggingConsole.current) {
        const columnTop = 44 + 16 + 64
        const availableHeight = window.innerHeight - bottomHeight - columnTop
        const desired = availableHeight - event.clientY + columnTop - 20
        scheduleSizeUpdate({
          consoleHeight: clampConsoleHeight(desired),
        })
      }
    },
    [bottomHeight, scheduleSizeUpdate]
  )

  const handleMouseUp = useCallback(() => {
    isDraggingEditor.current = false
    isDraggingSettings.current = false
    isDraggingBottom.current = false
    isDraggingConsole.current = false
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [handleMouseMove])

  const startDrag = useCallback(
    (type: 'editor' | 'settings' | 'bottom') => {
      if (type === 'editor') isDraggingEditor.current = true
      if (type === 'settings') isDraggingSettings.current = true
      if (type === 'bottom') isDraggingBottom.current = true
      if (type === 'bottom') isDraggingConsole.current = false
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = type === 'bottom' ? 'row-resize' : 'col-resize'
      document.body.style.userSelect = 'none'
    },
    [handleMouseMove, handleMouseUp]
  )

  const startConsoleDrag = useCallback(() => {
    isDraggingConsole.current = true
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
  }, [handleMouseMove, handleMouseUp])

  return {
    bottomHeight,
    consoleHeight,
    editorWidth,
    isCompactWorkspace,
    isConsoleVisible,
    isInspectorCollapsed,
    setIsConsoleVisible,
    settingsWidth,
    startBottomDrag: () => startDrag('bottom'),
    startConsoleDrag,
    startEditorDrag: () => startDrag('editor'),
    startSettingsDrag: () => startDrag('settings'),
    toggleInspector: () => setIsInspectorCollapsedPreference((prev) => !prev),
  }
}
