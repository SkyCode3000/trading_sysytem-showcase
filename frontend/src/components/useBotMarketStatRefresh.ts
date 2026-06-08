import { useCallback, useEffect, type MutableRefObject } from 'react'
import { loadSymbolMarketStats } from '../lib/marketMetadata'
import { useBotChartStore } from '../store/botChartStore'
import type { BotChartState } from '../store/botChartStore.types'
import {
  MARKET_STAT_REFRESH_MS,
  findSymbolMarketStat,
  normalizeMarketSymbol,
} from './botMarketDataControllerModel'

type UseBotMarketStatRefreshArgs = {
  activeSymbol: string | null
  selectedBotId: string | null
  stoppedRef: MutableRefObject<boolean>
  setMarketStat: BotChartState['setMarketStat']
}

export function useBotMarketStatRefresh({
  activeSymbol,
  selectedBotId,
  stoppedRef,
  setMarketStat,
}: UseBotMarketStatRefreshArgs) {
  const refreshMarketStat = useCallback(
    async (symbol: string | null) => {
      if (!symbol) {
        setMarketStat(null)
        return
      }
      const stats = await loadSymbolMarketStats({ forceRefresh: true })
      if (stoppedRef.current) return
      const currentSymbol = useBotChartStore.getState().symbol
      if (normalizeMarketSymbol(currentSymbol) !== normalizeMarketSymbol(symbol)) return
      setMarketStat(findSymbolMarketStat(stats, symbol))
    },
    [setMarketStat, stoppedRef],
  )

  useEffect(() => {
    if (!selectedBotId || !activeSymbol) return
    const timer = window.setInterval(() => {
      void refreshMarketStat(activeSymbol).catch(() => {
        if (!stoppedRef.current) setMarketStat(null)
      })
    }, MARKET_STAT_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [activeSymbol, refreshMarketStat, selectedBotId, setMarketStat, stoppedRef])

  return refreshMarketStat
}
