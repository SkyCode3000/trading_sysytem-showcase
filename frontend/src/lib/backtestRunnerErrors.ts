import {
  ApiClientError,
  type CompileLogEntry,
  type Diagnostic,
} from './api'

export const isCanceledRun = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  ((error as { code?: string }).code === 'REQUEST_CANCELED' ||
    (error as { code?: string }).code === 'API_CANCELED')

export const buildCompileFailureArtifacts = (error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown error'
  const diagnostics: Diagnostic[] = []
  const compileLog: CompileLogEntry[] = []

  if (error instanceof ApiClientError && error.span) {
    diagnostics.push({
      severity: 'error',
      message,
      line: error.span.line,
      col: error.span.col,
    })
  }

  if (error instanceof ApiClientError && error.trace?.length) {
    error.trace.forEach((traceLine) => {
      compileLog.push({
        level: 'error',
        message: traceLine,
      })
    })
  }

  if (compileLog.length === 0) {
    compileLog.push({
      level: 'error',
      message,
    })
  }

  return { message, diagnostics, compileLog }
}
