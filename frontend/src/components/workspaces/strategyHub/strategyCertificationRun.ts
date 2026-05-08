import type {
  StrategyCertificationEventSummary,
  StrategyCertificationResponse,
  StrategyControlSnapshot,
} from '../../../lib/api'
import { api } from '../../../lib/api'
import { loadScript, toScriptListItem } from '../../../lib/scriptCatalog'
import { useAppStore } from '../../../store/appStore'

export type SmartRunStage =
  | 'opening'
  | 'compile'
  | 'baseline'
  | 'passport'
  | 'scan_prepare'
  | 'scan_running'
  | 'verify_exact'
  | 'done'
  | 'blocked'
  | 'error'

export type SmartRunStatus = 'running' | 'done' | 'error' | 'paused'

export type SmartRunDepth = 'smart' | 'deep' | 'market_fit'

export type SmartRunTimelineItem = {
  id?: string
  status?: string
  stageLabel?: string
  message?: string
  detail?: string
  progress?: number
  createdAt?: number
}

export type SmartRunUpdate = {
  status?: SmartRunStatus
  stage: SmartRunStage
  label: string
  message: string
  detail?: string
  marketFitAttempted?: boolean
  progress?: number
  runId?: string | null
  timeline?: SmartRunTimelineItem[]
  snapshot?: StrategyControlSnapshot
}

export type SmartRunResult = {
  status: SmartRunStatus
  message: string
  stage: SmartRunStage
  label: string
  detail?: string
  progress: number
  runId?: string | null
  timeline?: SmartRunTimelineItem[]
  snapshot: StrategyControlSnapshot
}

type SmartRunCallbacks = {
  onUpdate?: (update: SmartRunUpdate) => void
}

type SmartRunOptions = {
  depth?: SmartRunDepth
  force?: boolean
  marketFitAttempted?: boolean
  resume?: boolean
}

const CERTIFICATION_POLL_MS = 1_200
const CERTIFICATION_MAX_POLLS = 720
const TERMINAL_CERTIFICATION_STATUSES = new Set(['completed', 'blocked', 'failed', 'canceled'])

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const isTerminalCertification = (response: StrategyCertificationResponse) =>
  TERMINAL_CERTIFICATION_STATUSES.has(response.job.status)

const certificationStage = (stage: string, status: string): SmartRunStage => {
  if (status === 'failed') return 'error'
  if (status === 'blocked' || stage === 'blocked') return 'blocked'
  if (stage.includes('compile')) return 'compile'
  if (stage.includes('scan') || stage.includes('market_fit')) return 'scan_running'
  if (stage.includes('exact')) return 'verify_exact'
  if (stage.includes('passport')) return 'passport'
  if (status === 'completed') return 'done'
  return 'opening'
}

const certificationStatus = (response: StrategyCertificationResponse): SmartRunStatus => {
  if (response.job.status === 'failed' || response.job.status === 'canceled') return 'error'
  if (response.job.status === 'blocked') return 'paused'
  if (response.job.status === 'completed') return 'done'
  return 'running'
}

const latestEventDetail = (response: StrategyCertificationResponse) =>
  response.events.at(-1)?.detail ?? response.job.detail ?? response.snapshot.decision.label

const certificationTimelineItem = (
  event: StrategyCertificationEventSummary,
): SmartRunTimelineItem => ({
  id: event.id,
  status: event.status,
  stageLabel: event.stage_label,
  message: event.message,
  detail: event.detail ?? undefined,
  progress: event.progress,
  createdAt: event.created_at,
})

const certificationTimeline = (response: StrategyCertificationResponse) =>
  response.events.slice(-6).map(certificationTimelineItem)

const certificationUpdate = (response: StrategyCertificationResponse): SmartRunUpdate => ({
  status: certificationStatus(response),
  stage: certificationStage(response.job.stage, response.job.status),
  label: response.job.stage_label,
  message: response.job.error ?? response.job.message,
  detail: latestEventDetail(response),
  progress: response.job.progress,
  runId: response.job.current_optimizer_run_id ?? null,
  timeline: certificationTimeline(response),
  marketFitAttempted: response.events.some((event) => event.stage.includes('market_fit')),
  snapshot: response.snapshot,
})

const certificationResult = (response: StrategyCertificationResponse): SmartRunResult => {
  const update = certificationUpdate(response)
  return {
    status: update.status ?? 'running',
    message: update.message,
    stage: update.stage,
    label: update.label,
    detail: update.detail,
    progress: update.progress ?? response.job.progress,
    runId: update.runId,
    timeline: update.timeline,
    snapshot: response.snapshot,
  }
}

const startOrResumeCertification = async (
  scriptId: string,
  resume: boolean,
  force: boolean,
): Promise<StrategyCertificationResponse> => {
  const request = force ? { force: true } : {}
  if (!resume) {
    return api.startStrategyCertification(scriptId, request)
  }
  try {
    return await api.strategyCertificationStatus(scriptId)
  } catch {
    return api.startStrategyCertification(scriptId, request)
  }
}

export const runStrategyCertificationCheck = async (
  scriptId: string,
  callbacks: SmartRunCallbacks = {},
  options: SmartRunOptions = {},
): Promise<SmartRunResult> => {
  callbacks.onUpdate?.({
    stage: 'opening',
    label: options.resume ? 'Resuming' : 'Opening',
    message: options.resume
      ? 'Restoring certification from the backend timeline...'
      : 'Opening strategy and starting automatic certification...',
    progress: 0.04,
  })

  const script = await loadScript(scriptId)
  const state = useAppStore.getState()
  state.setCurrentScript(toScriptListItem(script))
  state.setCode(script.code)

  let response = await startOrResumeCertification(
    scriptId,
    Boolean(options.resume),
    Boolean(options.force),
  )
  callbacks.onUpdate?.(certificationUpdate(response))

  for (let index = 0; index < CERTIFICATION_MAX_POLLS; index += 1) {
    if (isTerminalCertification(response)) {
      return certificationResult(response)
    }
    await sleep(CERTIFICATION_POLL_MS)
    response = await api.strategyCertificationStatus(scriptId)
    callbacks.onUpdate?.(certificationUpdate(response))
  }

  return {
    ...certificationResult(response),
    status: 'running',
    message: 'Certification is still running in the backend timeline.',
  }
}
