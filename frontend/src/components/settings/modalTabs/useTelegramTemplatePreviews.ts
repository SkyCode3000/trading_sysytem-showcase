import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type TelegramRenderedMessagePreview, type TelegramTemplateMacro } from '../../../lib/api'
import type { WorkspacePreviewContext } from '../../../lib/workspacePreviewContext'
import {
  buildTelegramDraftPreviewKey as telegramDraftPreviewKey,
  createEmptyTelegramTemplateDraft as emptyDraft,
  normalizeTelegramTemplateButtons as normalizedButtons,
  renderLocalTelegramTemplatePreview as renderLocalTelegramPreview,
  telegramTemplateSettings as templateSettings,
  type TelegramTemplateDraft,
} from './telegramTemplateDraft'

type UseTelegramTemplateRenderedPreviewOptions = {
  draft: TelegramTemplateDraft
  previewErrorMessage: string
  setError: Dispatch<SetStateAction<string | null>>
  setMacros: Dispatch<SetStateAction<TelegramTemplateMacro[]>>
  workspacePreview: WorkspacePreviewContext
}

export function useTelegramTemplateRenderedPreview({
  draft,
  previewErrorMessage,
  setError,
  setMacros,
  workspacePreview,
}: UseTelegramTemplateRenderedPreviewOptions) {
  const [serverPreview, setServerPreview] = useState<{
    key: string
    preview: TelegramRenderedMessagePreview
  } | null>(null)

  const draftPreviewKey = useMemo(
    () => telegramDraftPreviewKey(draft, workspacePreview.key),
    [draft, workspacePreview.key],
  )
  const localPreview = useMemo(
    () => renderLocalTelegramPreview(draft, workspacePreview.sampleData),
    [draft, workspacePreview.sampleData],
  )
  const preview = serverPreview?.key === draftPreviewKey ? serverPreview.preview : localPreview

  const refreshPreview = useCallback(async () => {
    setError(null)
    const requestKey = draftPreviewKey
    try {
      const response = await api.previewTelegramMessageTemplate({
        name: draft.name.trim() || emptyDraft().name,
        template_kind: draft.templateKind,
        body: draft.body,
        parse_mode: draft.parseMode,
        buttons: normalizedButtons(draft.buttons),
        settings: templateSettings(draft),
        sample_data: workspacePreview.sampleData,
      })
      setServerPreview({ key: requestKey, preview: response.preview })
      if (response.macros.length > 0) setMacros(response.macros)
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : previewErrorMessage)
    }
  }, [draft, draftPreviewKey, previewErrorMessage, setError, setMacros, workspacePreview.sampleData])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshPreview()
    }, 250)
    return () => window.clearTimeout(timer)
  }, [refreshPreview])

  return preview
}

type UseTelegramChartPreviewOptions = {
  includeChart: boolean
  workspacePreview: WorkspacePreviewContext
}

export function useTelegramChartPreview({
  includeChart,
  workspacePreview,
}: UseTelegramChartPreviewOptions) {
  const [chartPreviewUrl, setChartPreviewUrl] = useState<string | null>(null)
  const [chartPreviewLoading, setChartPreviewLoading] = useState(false)

  useEffect(() => {
    if (!includeChart || !workspacePreview.chartRenderPayload) {
      setChartPreviewLoading(false)
      setChartPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current)
        return null
      })
      return
    }

    let disposed = false
    let nextUrl: string | null = null
    const payload = workspacePreview.chartRenderPayload
    setChartPreviewLoading(true)
    const timer = window.setTimeout(() => {
      api
        .renderChartPreview({
          payload,
          width: 720,
          height: 405,
          device_scale: 1,
          wait_ms: 80,
        })
        .then((blob) => {
          if (disposed) return
          nextUrl = URL.createObjectURL(blob)
          setChartPreviewUrl((current) => {
            if (current) URL.revokeObjectURL(current)
            return nextUrl
          })
        })
        .catch(() => {
          if (!disposed) {
            setChartPreviewUrl((current) => {
              if (current) URL.revokeObjectURL(current)
              return null
            })
          }
        })
        .finally(() => {
          if (!disposed) setChartPreviewLoading(false)
        })
    }, 350)

    return () => {
      disposed = true
      window.clearTimeout(timer)
      if (nextUrl) URL.revokeObjectURL(nextUrl)
    }
  }, [includeChart, workspacePreview.key, workspacePreview.chartRenderPayload])

  return {
    chartPreviewUrl,
    chartPreviewLoading,
  }
}
