import Editor from '@monaco-editor/react'
import { Download, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useI18n } from '../../i18n'
import { refreshAccessToken } from '../../lib/api'
import Button from '../ui/Button'
import Modal from '../ui/Modal'

export type ScriptCompileArtifactItem = {
  id: string
  label: string
  kind: string
  file_name: string
  size_bytes: number
  href: string
}

type ArtifactState =
  | { status: 'idle'; content: string; error: string | null }
  | { status: 'loading'; content: string; error: string | null }
  | { status: 'loaded'; content: string; error: string | null }
  | { status: 'error'; content: string; error: string }

const formatBytes = (value: number) => {
  if (!Number.isFinite(value) || value <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)))
  const size = value / Math.pow(1024, index)
  return `${size >= 100 || index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`
}

const resolveArtifactLanguage = (fileName: string) => {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.cu')) return 'cpp'
  return 'plaintext'
}

const fetchArtifact = async (
  artifact: ScriptCompileArtifactItem,
  signal?: AbortSignal
) => {
  const token = await refreshAccessToken()
  const response = await fetch(artifact.href, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    signal,
  })
  if (!response.ok) {
    throw new Error(`Failed to load artifact (${response.status})`)
  }
  return response
}

export default function ScriptCompileArtifactModal({
  artifact,
  open,
  onClose,
  monacoTheme,
}: {
  artifact: ScriptCompileArtifactItem | null
  open: boolean
  onClose: () => void
  monacoTheme: string
}) {
  const { t } = useI18n()
  const [state, setState] = useState<ArtifactState>({
    status: 'idle',
    content: '',
    error: null,
  })
  const [isDownloading, setIsDownloading] = useState(false)

  const language = useMemo(
    () => (artifact ? resolveArtifactLanguage(artifact.file_name) : 'plaintext'),
    [artifact]
  )

  useEffect(() => {
    if (!open || !artifact) {
      setState({ status: 'idle', content: '', error: null })
      return
    }

    const controller = new AbortController()
    setState({ status: 'loading', content: '', error: null })

    void fetchArtifact(artifact, controller.signal)
      .then((response) => response.text())
      .then((content) => {
        if (controller.signal.aborted) return
        setState({ status: 'loaded', content, error: null })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setState({
          status: 'error',
          content: '',
          error: error instanceof Error ? error.message : 'Failed to load artifact',
        })
      })

    return () => controller.abort()
  }, [artifact, open])

  const handleDownload = useCallback(async () => {
    if (!artifact) return
    setIsDownloading(true)
    try {
      const response = await fetchArtifact(artifact)
      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = artifact.file_name
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch (error) {
      setState({
        status: 'error',
        content: '',
        error: error instanceof Error ? error.message : 'Failed to download artifact',
      })
    } finally {
      setIsDownloading(false)
    }
  }, [artifact])

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabelledBy="artifact-preview-title"
      panelClassName="flex h-[min(720px,calc(100dvh-2rem))] w-[min(1100px,96vw)] flex-col overflow-hidden p-0"
    >
      <div className="flex items-center justify-between gap-4 border-b border-border/70 px-5 py-4">
        <div className="min-w-0">
          <h3 id="artifact-preview-title" className="truncate text-sm font-semibold text-foreground">
            {artifact?.label ?? t('modal.artifact.previewTitle')}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{artifact?.file_name ?? '-'}</span>
            <span className="h-1 w-1 rounded-full bg-border/80" />
            <span>{artifact ? formatBytes(artifact.size_bytes) : '-'}</span>
            <span className="h-1 w-1 rounded-full bg-border/80" />
            <span>{artifact?.kind ?? language}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            onClick={handleDownload}
            disabled={!artifact || isDownloading}
            variant="secondary"
            size="sm"
          >
            {isDownloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {isDownloading ? t('modal.artifact.downloading') : t('modal.artifact.download')}
          </Button>
          <Button onClick={onClose} variant="ghost" size="sm">
            {t('common.close')}
          </Button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden bg-background/40">
        {state.status === 'loading' ? (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Loader2 size={16} className="animate-spin" />
              <span>{t('modal.artifact.loading')}</span>
            </div>
          </div>
        ) : state.status === 'error' ? (
          <div className="flex h-full items-center justify-center px-8 text-center">
            <div>
              <div className="text-sm font-medium text-destructive">{t('modal.artifact.unavailable')}</div>
              <div className="mt-2 text-sm text-muted-foreground">{state.error}</div>
            </div>
          </div>
        ) : (
          <Editor
            height="100%"
            language={language}
            theme={monacoTheme}
            value={state.content}
            options={{
              readOnly: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              wordWrap: 'on',
              fontSize: 13,
              fontFamily: 'Cascadia Code, Consolas, monospace',
              lineNumbers: 'on',
              renderLineHighlight: 'gutter',
              padding: { top: 18, bottom: 18 },
              automaticLayout: true,
            }}
          />
        )}
      </div>
    </Modal>
  )
}
