import { useCallback, useState, type Dispatch, type SetStateAction } from 'react'
import { api, type TradingViewRunSnapshot } from '../../../lib/api'

type UseTradingViewRunControlsOptions = {
  runSymbol: string
  runTimeframe: string
  setRunSnapshot: Dispatch<SetStateAction<TradingViewRunSnapshot | null>>
  setWorkspaceError: (message: string | null) => void
}

export function useTradingViewRunControls({
  runSymbol,
  runTimeframe,
  setRunSnapshot,
  setWorkspaceError,
}: UseTradingViewRunControlsOptions) {
  const [runSubmittingId, setRunSubmittingId] = useState<string | null>(null)
  const [runStopping, setRunStopping] = useState(false)

  const handleStartTradingViewRun = useCallback(
    async (strategyId: string) => {
      setRunSubmittingId(strategyId)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewStartRun({
          strategy_id: strategyId,
          symbol: runSymbol.trim() || 'BINANCE:SOLUSDT',
          timeframe: runTimeframe.trim() || '1m',
          require_auth: true,
        })
        setRunSnapshot(response.snapshot)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to start original TradingView run.',
        )
      } finally {
        setRunSubmittingId((current) => (current === strategyId ? null : current))
      }
    },
    [runSymbol, runTimeframe, setRunSnapshot, setWorkspaceError],
  )

  const handleStopTradingViewRun = useCallback(async () => {
    setRunStopping(true)
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewStopRun()
      setRunSnapshot(response.snapshot)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to stop original TradingView run.',
      )
    } finally {
      setRunStopping(false)
    }
  }, [setRunSnapshot, setWorkspaceError])

  return {
    runSubmittingId,
    runStopping,
    handleStartTradingViewRun,
    handleStopTradingViewRun,
  }
}
