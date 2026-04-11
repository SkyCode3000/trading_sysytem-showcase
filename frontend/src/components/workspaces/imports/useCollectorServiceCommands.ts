import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type TradingViewCollectorServiceSnapshot, type TradingViewCollectorSnapshot } from '../../../lib/api'

type RefreshOptions = { silent?: boolean }

type UseCollectorServiceCommandsOptions = {
  applyCollectorServiceSnapshot: (snapshot: TradingViewCollectorServiceSnapshot) => void
  refreshCollectorStatus: (options?: RefreshOptions) => Promise<void>
  refreshCorpus: (options?: RefreshOptions) => Promise<void>
  setCollectorSnapshot: Dispatch<SetStateAction<TradingViewCollectorSnapshot | null>>
  setWorkspaceError: (message: string | null) => void
}

export function useCollectorServiceCommands({
  applyCollectorServiceSnapshot,
  refreshCollectorStatus,
  refreshCorpus,
  setCollectorSnapshot,
  setWorkspaceError,
}: UseCollectorServiceCommandsOptions) {
  const [collectorServiceCommand, setCollectorServiceCommand] = useState<'start' | 'stop' | null>(
    null,
  )

  const handleStartCollectorService = useCallback(async () => {
    setCollectorServiceCommand('start')
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStartCollectorService()
      applyCollectorServiceSnapshot(response.snapshot)
      if (response.snapshot.reachable) {
        await refreshCollectorStatus({ silent: true })
        await refreshCorpus({ silent: true })
      }
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to start collector service.',
      )
    } finally {
      setCollectorServiceCommand((current) => (current === 'start' ? null : current))
    }
  }, [applyCollectorServiceSnapshot, refreshCollectorStatus, refreshCorpus, setWorkspaceError])

  const handleStopCollectorService = useCallback(async () => {
    setCollectorServiceCommand('stop')
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStopCollectorService()
      applyCollectorServiceSnapshot(response.snapshot)
      setCollectorSnapshot(null)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to stop collector service.',
      )
    } finally {
      setCollectorServiceCommand((current) => (current === 'stop' ? null : current))
    }
  }, [applyCollectorServiceSnapshot, setCollectorSnapshot, setWorkspaceError])

  return {
    collectorServiceCommand,
    handleStartCollectorService,
    handleStopCollectorService,
  }
}
