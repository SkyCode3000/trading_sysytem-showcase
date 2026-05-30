import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { runBacktest } from '../../../lib/backtestRunner'
import { appPermissions, hasPermission } from '../../../lib/permissions'
import { useAppStore } from '../../../store/appStore'
import { useAuthStore } from '../../../store/authStore'
import { useThemeStore } from '../../../store/themeStore'
import type { ScriptCompileArtifactItem } from '../../scriptCompile/ScriptCompileArtifactModal'
import useScriptCompileStatus from '../../scriptCompile/useScriptCompileStatus'
import {
  buildToolbarPipelineInfo,
  buildToolbarStatusInfo,
} from './editorToolbarModel'

export default function useEditorWorkspaceToolbarState() {
  const {
    compileDiagnostics,
    currentScript,
    error,
    isLoading,
    lastCompileKey,
    openEditorDialog,
    runBarsCount,
    runMode,
    runProgress,
    runStartedAt,
  } = useAppStore(
    (state) => ({
      compileDiagnostics: state.compileDiagnostics,
      currentScript: state.currentScript,
      error: state.error,
      isLoading: state.isLoading,
      lastCompileKey: state.lastCompileKey,
      openEditorDialog: state.openEditorDialog,
      runBarsCount: state.runBarsCount,
      runMode: state.runMode,
      runProgress: state.runProgress,
      runStartedAt: state.runStartedAt,
    }),
    shallow
  )
  const user = useAuthStore((state) => state.user)
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const canCompile = hasPermission(user, appPermissions.strategy.compile)
  const canWriteStrategies = hasPermission(user, appPermissions.strategy.write)
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)
  const [selectedArtifact, setSelectedArtifact] = useState<ScriptCompileArtifactItem | null>(null)
  const [isArtifactsMenuOpen, setIsArtifactsMenuOpen] = useState(false)
  const [artifactsMenuPosition, setArtifactsMenuPosition] = useState<{ top: number; left: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const artifactsMenuRef = useRef<HTMLDivElement | null>(null)
  const artifactsButtonRef = useRef<HTMLButtonElement | null>(null)
  const compileStatus = useScriptCompileStatus(
    currentScript ? { id: currentScript.id, name: currentScript.name } : null
  )

  const monacoTheme =
    themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'

  useEffect(() => {
    if (!isLoading && lastCompileKey) {
      setLastCompileAt(Date.now())
    }
  }, [isLoading, lastCompileKey])

  useEffect(() => {
    if (!selectedArtifact) return
    const stillExists = compileStatus.artifacts.some((artifact) => artifact.id === selectedArtifact.id)
    if (!stillExists) {
      setSelectedArtifact(null)
    }
  }, [compileStatus.artifacts, selectedArtifact])

  useEffect(() => {
    if (!isLoading) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 200)
    return () => window.clearInterval(timer)
  }, [isLoading])

  useEffect(() => {
    if (!isArtifactsMenuOpen) return undefined

    const updateMenuPosition = () => {
      const rect = artifactsButtonRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuWidth = 256
      const left = Math.min(rect.left, window.innerWidth - menuWidth - 12)
      setArtifactsMenuPosition({
        top: rect.bottom + 8,
        left: Math.max(12, left),
      })
    }

    updateMenuPosition()

    const handlePointerDown = (event: MouseEvent) => {
      if (artifactsMenuRef.current?.contains(event.target as Node)) return
      if (artifactsButtonRef.current?.contains(event.target as Node)) return
      setIsArtifactsMenuOpen(false)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsArtifactsMenuOpen(false)
    }

    const handleScroll = () => updateMenuPosition()

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', updateMenuPosition)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', updateMenuPosition)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [isArtifactsMenuOpen])

  const handleCompileAndRun = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }, [])

  const handleRunLoadedHistory = useCallback(async () => {
    await runBacktest({ historyScope: 'loaded' })
  }, [])

  const statusInfo = useMemo(
    () =>
      buildToolbarStatusInfo({
        compileDiagnostics,
        error,
        isLoading,
        lastCompileAt,
        now,
        runBarsCount,
        runMode,
        runProgress,
        runStartedAt,
      }),
    [
      compileDiagnostics,
      error,
      isLoading,
      lastCompileAt,
      now,
      runBarsCount,
      runMode,
      runProgress,
      runStartedAt,
    ],
  )

  const pipelineInfo = useMemo(
    () =>
      buildToolbarPipelineInfo({
        artifactsCount: compileStatus.artifacts.length,
        currentScriptSaved: Boolean(currentScript),
        error: compileStatus.error,
        isLoading: compileStatus.isLoading,
        status: compileStatus.status,
      }),
    [
      compileStatus.artifacts.length,
      compileStatus.error,
      compileStatus.isLoading,
      compileStatus.status,
      currentScript,
    ],
  )

  const selectArtifact = (artifact: ScriptCompileArtifactItem) => {
    setSelectedArtifact(artifact)
    setIsArtifactsMenuOpen(false)
  }

  return {
    artifactsButtonRef,
    artifactsMenuPosition,
    artifactsMenuRef,
    compileArtifacts: compileStatus.artifacts,
    canCompile,
    canWriteStrategies,
    handleCompileAndRun,
    handleRunLoadedHistory,
    isArtifactsMenuOpen,
    isLoading,
    monacoTheme,
    openEditorDialog,
    pipelineInfo,
    selectedArtifact,
    selectArtifact,
    setIsArtifactsMenuOpen,
    setSelectedArtifact,
    statusInfo,
  }
}
