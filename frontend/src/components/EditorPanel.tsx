import Editor from '@monaco-editor/react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { api } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { addHistoryEntry } from '../lib/editorHistory'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../lib/scriptCatalog'
import { useAppStore } from '../store/appStore'
import { DEFAULT_CODE } from '../store/appStore.defaults'
import { shallow } from 'zustand/shallow'
import { useThemeStore } from '../store/themeStore'
import {
  buildMonacoTheme,
  scheduleIdleTask,
  type MonacoApi,
  type MonacoEditor,
} from './editor/monacoEditorTheme'
import { registerPineMonarchLanguage } from './editor/pineMonarchLanguage'
import AiCodeReviewPanel, { type AiCodeReviewMode } from './editor/AiCodeReviewPanel'
import Button from './ui/Button'
import Input from './ui/Input'
import Modal from './ui/Modal'
import ScriptSearchModal from './ScriptSearchModal'

const EditorHistoryModal = lazy(() => import('./EditorHistoryModal'))
const OPEN_SCRIPT_KINDS = ['strategy', 'indicator'] as const

type EditorPanelProps = {
  onOpenLibrary?: () => void
  onOpenScript?: (scriptId: string) => void
}

export default function EditorPanel({ onOpenLibrary, onOpenScript }: EditorPanelProps) {
  const { t } = useI18n()
  const {
    code,
    setCode,
    aiCodeReview,
    setAiCodeReview,
    compileDiagnostics,
    scriptMetadata,
    setGlobalError,
    currentScript,
    setCurrentScript,
    scripts,
    setScripts,
    activeEditorDialog,
    closeEditorDialog,
  } = useAppStore(
    (state) => ({
      code: state.code,
      setCode: state.setCode,
      aiCodeReview: state.aiCodeReview,
      setAiCodeReview: state.setAiCodeReview,
      compileDiagnostics: state.compileDiagnostics,
      scriptMetadata: state.scriptMetadata,
      setGlobalError: state.setGlobalError,
      currentScript: state.currentScript,
      setCurrentScript: state.setCurrentScript,
      scripts: state.scripts,
      setScripts: state.setScripts,
      activeEditorDialog: state.activeEditorDialog,
      closeEditorDialog: state.closeEditorDialog,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const editorRef = useRef<MonacoEditor | null>(null)
  const monacoRef = useRef<MonacoApi | null>(null)
  const runRef = useRef<() => void>(() => {})
  const editorContainerRef = useRef<HTMLDivElement | null>(null)
  const languageFeaturesCleanupRef = useRef<(() => void) | null>(null)
  const [scriptName, setScriptName] = useState('')
  const [isSavingScript, setIsSavingScript] = useState(false)
  const [aiReviewMode, setAiReviewMode] = useState<AiCodeReviewMode>('unified')
  
  const monacoTheme =
    themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'
  const isAiDiffVisible = Boolean(aiCodeReview && aiReviewMode === 'unified')

  useEffect(() => {
    const monaco = monacoRef.current
    const editor = editorRef.current
    if (!monaco || !editor) return
    const model = editor.getModel()
    if (!model) return

    const markers = compileDiagnostics.map((diag) => ({
      severity:
        diag.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : diag.severity === 'warn' || diag.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Hint,
      message: diag.message,
      startLineNumber: diag.line || 1,
      startColumn: diag.col || 1,
      endLineNumber: diag.line || 1,
      endColumn: (diag.col || 1) + 1,
    }))

    monaco.editor.setModelMarkers(model, 'pine', markers)
  }, [compileDiagnostics])

  useEffect(() => {
    if (isAiDiffVisible) return
    const element = editorContainerRef.current
    if (!element) return
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      editorRef.current?.layout({ width, height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [isAiDiffVisible])

  useEffect(() => {
    if (!isAiDiffVisible) return
    editorRef.current = null
  }, [isAiDiffVisible])

  useEffect(() => {
    return () => {
      languageFeaturesCleanupRef.current?.()
      languageFeaturesCleanupRef.current = null
      editorRef.current = null
      monacoRef.current = null
    }
  }, [])

  useEffect(() => {
    if (activeEditorDialog === 'save') {
      setScriptName(currentScript?.name || '')
    } else if (activeEditorDialog === 'saveAs') {
      setScriptName(currentScript?.name ? `${currentScript.name} copy` : '')
    } else if (activeEditorDialog === 'new') {
      setScriptName('')
    }
  }, [activeEditorDialog, currentScript?.name])

  const handleSave = async () => {
    if (isSavingScript) return
    const saveMode = activeEditorDialog
    const saveAsNewScript = saveMode === 'new' || saveMode === 'saveAs'
    const fallbackName = saveAsNewScript ? t('workspace.untitledScript') : currentScript?.name
    const name = scriptName.trim() || fallbackName || t('workspace.untitledScript')
    const nextCode = saveMode === 'new' ? DEFAULT_CODE : code
    try {
      setIsSavingScript(true)
      const saved = await api.saveScript(name, nextCode, saveAsNewScript ? undefined : currentScript?.id)
      setCurrentScript(toScriptListItem(saved))
      setScripts(toScriptListItems(upsertCachedScript(saved)))
      if (nextCode !== code) {
        setCode(nextCode)
        setAiCodeReview(null)
      }
      onOpenScript?.(saved.id)
      addHistoryEntry({
        scriptId: saved.id,
        name: saved.name,
        version: saved.version,
        code: saved.code,
      })
      closeEditorDialog()
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setIsSavingScript(false)
    }
  }

  const handleLoad = async (script: (typeof scripts)[0]) => {
    try {
      if (script.code) {
        setCode(script.code)
        setAiCodeReview(null)
        setCurrentScript(script)
        onOpenScript?.(script.id)
        closeEditorDialog()
        return
      }

      const loaded = await loadScript(script.id)
      setScripts(toScriptListItems(upsertCachedScript(loaded)))
      setCurrentScript(toScriptListItem(loaded))
      setCode(loaded.code)
      setAiCodeReview(null)
      onOpenScript?.(loaded.id)
      closeEditorDialog()
    } catch (err) {
      setGlobalError(err instanceof Error ? err.message : 'Failed to load saved script')
    }
  }

  const handleSelectSavedScript = (scriptId: string) => {
    const script = scripts.find((item) => item.id === scriptId)
    if (script) {
      void handleLoad(script)
      return
    }
    void loadScript(scriptId)
      .then((loaded) => {
        setScripts(toScriptListItems(upsertCachedScript(loaded)))
        setCurrentScript(toScriptListItem(loaded))
        setCode(loaded.code)
        setAiCodeReview(null)
        onOpenScript?.(loaded.id)
        closeEditorDialog()
      })
      .catch((err) => {
        setGlobalError(err instanceof Error ? err.message : 'Failed to load saved script')
      })
  }

  const handleCompileAndRun = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }, [])

  const handleEditorChange = useCallback((value?: string) => {
    const nextCode = value || ''
    setCode(nextCode)
    const review = useAppStore.getState().aiCodeReview
    if (review && review.afterCode !== nextCode) {
      setAiCodeReview({ ...review, afterCode: nextCode })
    }
  }, [setAiCodeReview, setCode])

  useEffect(() => {
    runRef.current = handleCompileAndRun
  }, [handleCompileAndRun])

  
  return (
    <div className="h-full flex flex-col overflow-hidden bg-transparent">
      {aiCodeReview && (
        <AiCodeReviewPanel
          themeId={themeId}
          review={aiCodeReview}
          mode={aiReviewMode}
          onModeChange={setAiReviewMode}
        />
      )}
      {!isAiDiffVisible && (
        <div ref={editorContainerRef} className="flex-1 min-h-0 overflow-hidden">
          <Editor
            height="100%"
            width="100%"
            defaultLanguage="pine"
            theme={monacoTheme}
            value={code}
            onChange={handleEditorChange}
            options={{
              minimap: { enabled: true, scale: 1 },
              fontSize: 13,
              fontFamily: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
              fontLigatures: false,
              lineHeight: 20,
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: false,
              tabSize: 4,
              wordWrap: 'on',
              padding: { top: 20, bottom: 20 },
            }}
            beforeMount={(monaco) => {
              monaco.editor.defineTheme('tv-dark', buildMonacoTheme('dark-pro', 'vs-dark'))
              monaco.editor.defineTheme('tv-light', buildMonacoTheme('light-pro', 'vs'))
              monaco.editor.defineTheme('tv-contrast', buildMonacoTheme('contrast', 'hc-black'))
              registerPineMonarchLanguage(monaco)
            }}
            onMount={(editor, monaco) => {
              editorRef.current = editor as MonacoEditor
              monacoRef.current = monaco as MonacoApi
              const container = editorContainerRef.current
              if (container) {
                const { width, height } = container.getBoundingClientRect()
                if (width > 0 && height > 0) {
                  (editor as MonacoEditor).layout({ width, height })
                }
              }
              languageFeaturesCleanupRef.current?.()
              languageFeaturesCleanupRef.current = scheduleIdleTask(() => {
                void import('../lib/pineLanguage')
                  .then(({ registerPineLanguageFeatures }) => {
                    if (monacoRef.current !== (monaco as MonacoApi)) {
                      return
                    }
                    registerPineLanguageFeatures(monaco)
                  })
                  .catch(() => {})
              })
              if (monaco?.KeyMod && monaco?.KeyCode && 'addCommand' in editor) {
                (editor as { addCommand: (binding: number, handler: () => void) => void }).addCommand(
                  monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
                  () => runRef.current()
                )
              }
            }}
          />
        </div>
      )}

      <Modal
        open={activeEditorDialog === 'save' || activeEditorDialog === 'saveAs' || activeEditorDialog === 'new'}
        onClose={closeEditorDialog}
        ariaLabelledBy="save-script-title"
        panelClassName="p-4 w-80"
      >
        <h3 id="save-script-title" className="font-bold mb-4">
          {activeEditorDialog === 'new'
            ? t('editor.newScript')
            : activeEditorDialog === 'saveAs'
              ? t('editor.saveScriptAs')
              : t('editor.saveScript')}
        </h3>
        <Input
          type="text"
          value={scriptName}
          onChange={(e) => setScriptName(e.target.value)}
          placeholder={t('editor.scriptName')}
          className="mb-4"
          autoFocus
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void handleSave()
            }
          }}
        />
        <div className="flex gap-2 justify-end">
          <Button onClick={closeEditorDialog} variant="secondary" size="sm" disabled={isSavingScript}>
            {t('editor.cancel')}
          </Button>
          <Button onClick={handleSave} variant="primary" size="sm" disabled={isSavingScript}>
            {isSavingScript ? t('editor.saving') : t('editor.save')}
          </Button>
        </div>
      </Modal>

      <ScriptSearchModal
        open={activeEditorDialog === 'load'}
        scripts={scripts}
        activeScriptId={currentScript?.id ?? null}
        onSelect={handleSelectSavedScript}
        onClose={closeEditorDialog}
        onOpenLibrary={onOpenLibrary}
        title={t('editor.openScript')}
        allowedKinds={OPEN_SCRIPT_KINDS}
        defaultKindFilter="all"
      />

      <Suspense fallback={null}>
        <EditorHistoryModal
          open={activeEditorDialog === 'history'}
          onClose={closeEditorDialog}
          monacoTheme={monacoTheme}
          currentCode={code}
          currentScriptId={currentScript?.id}
          currentScriptName={currentScript?.name}
          scriptTitle={scriptMetadata?.title}
        />
      </Suspense>
    </div>
  )
}
