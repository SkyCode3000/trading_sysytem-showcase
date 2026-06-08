import { useEffect, useMemo, useState } from 'react'
import { loadScripts, toScriptListItems } from '../../../lib/scriptCatalog'
import { runStrategyPreview, type StrategyPreviewRunState } from '../../../lib/strategyPreviewRunner'
import {
  buildWorkspacePreviewContext,
  type WorkspacePreviewContext,
} from '../../../lib/workspacePreviewContext'
import type { SavedScript } from '../../../store/appStore'
import {
  isAbortLikeError as isAbortLike,
  mergeSavedStrategyScripts as mergeScripts,
} from './telegramTemplateDraft'

export type TelegramTemplateStudioPreviewState = StrategyPreviewRunState & {
  scripts: SavedScript[]
}

type UseTelegramStrategyPreviewOptions = {
  selectedStrategyId: string
  studioPreviewState: TelegramTemplateStudioPreviewState
  previewErrorMessage: string
}

export function useTelegramStrategyPreview({
  selectedStrategyId,
  studioPreviewState,
  previewErrorMessage,
}: UseTelegramStrategyPreviewOptions) {
  const [strategyCatalog, setStrategyCatalog] = useState<SavedScript[]>([])
  const [previewRunState, setPreviewRunState] = useState<StrategyPreviewRunState | null>(null)
  const [previewRunLoading, setPreviewRunLoading] = useState(false)
  const [previewRunError, setPreviewRunError] = useState<string | null>(null)

  useEffect(() => {
    let disposed = false
    const localScripts = mergeScripts([
      ...(studioPreviewState.currentScript ? [studioPreviewState.currentScript] : []),
      ...studioPreviewState.scripts.filter((script) => (script.kind ?? 'strategy') === 'strategy'),
    ])
    if (localScripts.length > 0) {
      setStrategyCatalog(localScripts)
    }
    loadScripts({ kind: 'strategy', scope: 'visible', maxAgeMs: 60_000, limit: 200 })
      .then((scripts) => {
        if (disposed) return
        setStrategyCatalog(mergeScripts([...localScripts, ...toScriptListItems(scripts)]))
      })
      .catch(() => undefined)
    return () => {
      disposed = true
    }
  }, [studioPreviewState.currentScript, studioPreviewState.scripts])

  useEffect(() => {
    if (selectedStrategyId === 'auto' || selectedStrategyId === studioPreviewState.currentScript?.id) {
      setPreviewRunState(null)
      setPreviewRunLoading(false)
      setPreviewRunError(null)
      return
    }

    const controller = new AbortController()
    setPreviewRunState(null)
    setPreviewRunLoading(true)
    setPreviewRunError(null)
    runStrategyPreview({
      scriptId: selectedStrategyId,
      symbol: studioPreviewState.symbol,
      timeframe: studioPreviewState.timeframe,
      signal: controller.signal,
    })
      .then((state) => {
        setPreviewRunState(state)
      })
      .catch((nextError) => {
        if (isAbortLike(nextError)) return
        setPreviewRunState(null)
        setPreviewRunError(
          nextError instanceof Error ? nextError.message : previewErrorMessage,
        )
      })
      .finally(() => {
        if (!controller.signal.aborted) setPreviewRunLoading(false)
      })

    return () => controller.abort()
  }, [
    selectedStrategyId,
    studioPreviewState.currentScript?.id,
    studioPreviewState.symbol,
    studioPreviewState.timeframe,
    previewErrorMessage,
  ])

  const selectedStrategy = useMemo(
    () =>
      selectedStrategyId === 'auto'
        ? studioPreviewState.currentScript
        : strategyCatalog.find((script) => script.id === selectedStrategyId) ?? null,
    [selectedStrategyId, strategyCatalog, studioPreviewState.currentScript],
  )
  const needsPreviewRun =
    selectedStrategyId !== 'auto' && selectedStrategyId !== studioPreviewState.currentScript?.id
  const previewRunReady = !needsPreviewRun || Boolean(previewRunState)
  const effectivePreviewState = previewRunState ?? studioPreviewState
  const workspacePreview = useMemo<WorkspacePreviewContext>(
    () => buildWorkspacePreviewContext(effectivePreviewState, 'studio', selectedStrategy),
    [effectivePreviewState, selectedStrategy],
  )

  return {
    strategyCatalog,
    previewRunLoading,
    previewRunError,
    previewRunReady,
    workspacePreview,
  }
}
