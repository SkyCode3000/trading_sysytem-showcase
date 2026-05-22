import { Suspense, lazy, useCallback } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { useAppStore } from '../../store/appStore'
import { AiCodeReviewActions } from '../editor/AiCodeReviewPanel'
import EditorConsoleToggle from './editorWorkspace/EditorConsoleToggle'
import EditorWorkspacePanelFallback from './editorWorkspace/EditorWorkspacePanelFallback'
import EditorWorkspaceResizeHandle from './editorWorkspace/EditorWorkspaceResizeHandle'
import useEditorWorkspaceLayout from './editorWorkspace/useEditorWorkspaceLayout'
import EditorWorkspaceToolbar from './EditorWorkspaceToolbar'

const ChartPanel = lazy(() => import('../ChartPanel'))
const ConsolePanel = lazy(() => import('../ConsolePanel'))
const EditorPanel = lazy(() => import('../EditorPanel'))
const StrategyReportPanel = lazy(() => import('../StrategyReportPanel'))
const StrategySettingsPanel = lazy(() => import('../StrategySettingsPanel'))

type EditorWorkspaceProps = {
  onOpenLibrary?: () => void
  onOpenScript?: (scriptId: string) => void
}

export default function EditorWorkspace({
  onOpenLibrary,
  onOpenScript,
}: EditorWorkspaceProps) {
  const { t } = useI18n()
  const layout = useEditorWorkspaceLayout()
  const { logCount, aiCodeReview, setAiCodeReview, setCode } = useAppStore(
    (state) => ({
      logCount: (state.compileLog?.length ?? 0) + (state.result?.runtimeLogs?.length ?? 0),
      aiCodeReview: state.aiCodeReview,
      setAiCodeReview: state.setAiCodeReview,
      setCode: state.setCode,
    }),
    shallow
  )
  const handleAcceptAiChanges = useCallback(() => {
    setAiCodeReview(null)
  }, [setAiCodeReview])
  const handleRollbackAiChanges = useCallback(() => {
    const review = useAppStore.getState().aiCodeReview
    if (!review) return
    setCode(review.beforeCode)
    setAiCodeReview(null)
  }, [setAiCodeReview, setCode])
  const reviewActions = aiCodeReview ? (
    <AiCodeReviewActions
      onAccept={handleAcceptAiChanges}
      onRollback={handleRollbackAiChanges}
    />
  ) : null

  return (
    <main className={cn('editor-workspace-main flex-1 px-3 pb-3 sm:px-4 sm:pb-4', layout.isCompactWorkspace ? 'overflow-y-auto' : 'overflow-hidden')}>
      <div className={cn('flex flex-col', layout.isCompactWorkspace ? 'min-h-full gap-3 overflow-visible' : 'h-full overflow-hidden')}>
        <EditorWorkspaceToolbar
          isInspectorCollapsed={layout.isInspectorCollapsed}
          onToggleInspector={layout.toggleInspector}
        />

        <div className={cn('flex min-h-0 flex-1 overflow-hidden', layout.isCompactWorkspace && 'min-h-0 flex-col gap-3 overflow-visible')}>
          <div
            style={layout.isCompactWorkspace ? undefined : { width: layout.editorWidth }}
            className={cn(
              'flex min-w-0 flex-col overflow-hidden',
              layout.isCompactWorkspace ? 'min-h-[420px] w-full flex-none' : 'flex-shrink-0'
            )}
          >
            <div className="shell-panel min-h-0 flex-1 overflow-hidden rounded-lg">
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.editor')} />}>
                <EditorPanel onOpenLibrary={onOpenLibrary} onOpenScript={onOpenScript} />
              </Suspense>
            </div>

            {layout.isConsoleVisible ? (
              <>
                <EditorWorkspaceResizeHandle direction="row" onMouseDown={layout.startConsoleDrag} />
                <div
                  style={{ height: layout.consoleHeight }}
                  className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
                >
                  <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.console')} />}>
                    <ConsolePanel
                      embedded
                      onHide={() => layout.setIsConsoleVisible(false)}
                      reviewActions={reviewActions}
                    />
                  </Suspense>
                </div>
              </>
            ) : (
              <EditorConsoleToggle
                logCount={logCount}
                onShow={() => layout.setIsConsoleVisible(true)}
                reviewActions={reviewActions}
              />
            )}
          </div>

          <EditorWorkspaceResizeHandle
            direction="col"
            onMouseDown={layout.startEditorDrag}
            hidden={layout.isCompactWorkspace}
          />

          <div className={cn('shell-panel flex min-w-0 overflow-hidden rounded-lg', layout.isCompactWorkspace ? 'min-h-[360px] flex-none' : 'flex-1')}>
            <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.chart')} />}>
              <ChartPanel showToolbar />
            </Suspense>
          </div>

          <EditorWorkspaceResizeHandle
            direction="col"
            onMouseDown={layout.startSettingsDrag}
            hidden={layout.isInspectorCollapsed || layout.isCompactWorkspace}
          />

          {!layout.isInspectorCollapsed && (
            <div
              style={{ width: layout.settingsWidth }}
              className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
            >
              <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.settings')} />}>
                <StrategySettingsPanel />
              </Suspense>
            </div>
          )}
        </div>

        <EditorWorkspaceResizeHandle
          direction="row"
          onMouseDown={layout.startBottomDrag}
          hidden={layout.isCompactWorkspace}
        />

        <div
          style={layout.isCompactWorkspace ? undefined : { height: layout.bottomHeight }}
          className={cn(
            'shell-panel flex-shrink-0 overflow-hidden rounded-lg',
            layout.isCompactWorkspace && 'min-h-[360px]'
          )}
        >
          <Suspense fallback={<EditorWorkspacePanelFallback label={t('editor.fallback.report')} />}>
            <StrategyReportPanel />
          </Suspense>
        </div>
      </div>
    </main>
  )
}
