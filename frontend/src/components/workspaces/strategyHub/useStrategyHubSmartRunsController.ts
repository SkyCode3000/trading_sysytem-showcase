import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { permissionDeniedMessage } from '../../../lib/errorMessages'
import { appPermissions } from '../../../lib/permissions'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import {
  applyWorkspaceSmartRunPatch,
  type WorkspaceSmartRunState,
  type WorkspaceSmartRuns,
} from './strategyHubWorkspaceSmartRuns'
import {
  runStrategyCertificationCheck,
  type SmartRunDepth,
  type SmartRunUpdate,
} from './strategyCertificationRun'
import {
  persistWorkspaceSmartRuns,
  readWorkspaceSmartRuns,
} from './strategyWorkspaceSettings'

type UseStrategyHubSmartRunsControllerOptions = {
  canRunSmartCheck: boolean
  setError: (error: string | null) => void
  setSnapshots: Dispatch<SetStateAction<Record<string, StrategyControlSnapshot>>>
  workspaceScripts: SavedScriptListItem[]
}

export type StrategyHubSmartRunOptions = {
  depth?: SmartRunDepth
  force?: boolean
  importRun?: boolean
  resume?: boolean
  marketFitAttempted?: boolean
}

export function useStrategyHubSmartRunsController({
  canRunSmartCheck,
  setError,
  setSnapshots,
  workspaceScripts,
}: UseStrategyHubSmartRunsControllerOptions) {
  const [smartRuns, setSmartRuns] = useState<WorkspaceSmartRuns>(() =>
    readWorkspaceSmartRuns() as WorkspaceSmartRuns,
  )
  const resumedSmartRunIdsRef = useRef(new Set<string>())

  const handleSmartRun = useCallback(
    async (
      scriptId: string,
      options: StrategyHubSmartRunOptions = {},
    ) => {
      if (!canRunSmartCheck) {
        setError(permissionDeniedMessage(appPermissions.strategy.certify))
        return
      }
      const depth = options.depth ?? 'deep'
      resumedSmartRunIdsRef.current.add(scriptId)
      const writeSmartRun = (patch: Partial<WorkspaceSmartRunState>) => {
        setSmartRuns((current) => {
          const next = applyWorkspaceSmartRunPatch(current, scriptId, patch)
          persistWorkspaceSmartRuns(next)
          return next
        })
      }

      writeSmartRun({
        status: 'running',
        depth,
        stage: 'opening',
        label: options.resume
          ? 'Resuming'
          : options.importRun
            ? 'Import passport'
            : depth === 'deep'
              ? 'Full check'
              : 'Starting',
        message: options.resume
          ? 'Restoring strategy check after page refresh...'
          : options.importRun
            ? 'Import completed. Building passport and launching the automatic deep scan...'
            : depth === 'deep'
              ? 'Starting automatic full strategy check...'
              : 'Starting automatic strategy check...',
        progress: 0.03,
        marketFitAttempted: options.marketFitAttempted ?? false,
      })
      try {
        const result = await runStrategyCertificationCheck(
          scriptId,
          {
            onUpdate: (update: SmartRunUpdate) => {
              writeSmartRun({
                status: update.status ?? 'running',
                stage: update.stage,
                label: update.label,
                message: update.message,
                detail: update.detail,
                progress: update.progress,
                runId: update.runId,
                timeline: update.timeline,
                ...(update.marketFitAttempted === undefined
                  ? {}
                  : { marketFitAttempted: update.marketFitAttempted }),
                error: undefined,
              })

              const snapshot = update.snapshot
              if (snapshot) {
                setSnapshots((current) => ({ ...current, [scriptId]: snapshot }))
              }
            },
          },
          {
            depth,
            force: options.force,
            marketFitAttempted: options.marketFitAttempted,
            resume: options.resume,
          },
        )
        setSnapshots((current) => ({ ...current, [scriptId]: result.snapshot }))
        writeSmartRun({
          status: result.status,
          stage: result.stage,
          label: result.label,
          message: result.message,
          detail: result.detail ?? result.snapshot.decision.reason,
          progress: result.progress,
          runId: result.runId,
          timeline: result.timeline,
          error: undefined,
        })
      } catch (err) {
        writeSmartRun({
          status: 'error',
          stage: 'error',
          label: 'Error',
          error: err instanceof Error ? err.message : 'Smart check failed',
          progress: 1,
        })
      }
    },
    [canRunSmartCheck, setError, setSnapshots],
  )

  useEffect(() => {
    for (const script of workspaceScripts) {
      if (!canRunSmartCheck) continue
      const state = smartRuns[script.id]
      if (state?.status !== 'running') continue
      if (resumedSmartRunIdsRef.current.has(script.id)) continue
      resumedSmartRunIdsRef.current.add(script.id)
      void handleSmartRun(script.id, {
        depth: state.depth === 'market_fit' ? 'market_fit' : 'deep',
        marketFitAttempted: state.marketFitAttempted ?? false,
        resume: true,
      })
    }
  }, [canRunSmartCheck, handleSmartRun, smartRuns, workspaceScripts])

  return {
    handleSmartRun,
    setSmartRuns,
    smartRuns,
  }
}
