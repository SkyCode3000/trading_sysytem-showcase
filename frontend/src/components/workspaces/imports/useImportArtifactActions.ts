import { useState } from 'react'
import { api, type TradingViewImportArtifactKind } from '../../../lib/api'

type UseImportArtifactActionsOptions = {
  setWorkspaceError: (value: string | null) => void
}

export function useImportArtifactActions({
  setWorkspaceError,
}: UseImportArtifactActionsOptions) {
  const [openingArtifactKey, setOpeningArtifactKey] = useState<string | null>(null)

  const openImportArtifact = async (
    scriptId: string,
    kind: TradingViewImportArtifactKind,
  ) => {
    const actionKey = `${scriptId}:${kind}`
    setOpeningArtifactKey(actionKey)
    try {
      const { blob, fileName } = await api.tradingviewFetchImportArtifact(scriptId, kind)
      const url = URL.createObjectURL(blob)
      const popup = window.open(url, '_blank', 'noopener,noreferrer')

      if (!popup) {
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.target = '_blank'
        anchor.rel = 'noreferrer'
        anchor.download = fileName ?? `${scriptId}-${kind}`
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
      }

      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setWorkspaceError(null)
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : `Failed to open ${kind} artifact for ${scriptId}.`
      setWorkspaceError(message)
    } finally {
      setOpeningArtifactKey((current) => (current === actionKey ? null : current))
    }
  }

  return {
    openingArtifactKey,
    openImportArtifact,
  }
}
