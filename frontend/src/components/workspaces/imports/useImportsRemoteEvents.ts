import { useEffect, type Dispatch, type SetStateAction } from 'react'
import { shallow } from 'zustand/shallow'
import type {
  TradingViewCollectorSnapshot,
  TradingViewIgnoredAttempt,
  TradingViewImportedScript,
  TradingViewRunSnapshot,
} from '../../../lib/api'
import { useAppEventsStore } from '../../../store/appEventsStore'
import {
  mergeCompileStatusIntoImport,
  upsertIgnoredAttempt,
  upsertImportedStrategy,
} from './utils'

type UseImportsRemoteEventsArgs = {
  markCollectorServiceConnected: () => void
  setCollectorSnapshot: Dispatch<SetStateAction<TradingViewCollectorSnapshot | null>>
  setIgnoredAttempts: Dispatch<SetStateAction<TradingViewIgnoredAttempt[]>>
  setImports: Dispatch<SetStateAction<TradingViewImportedScript[]>>
  setRunSnapshot: Dispatch<SetStateAction<TradingViewRunSnapshot | null>>
}

export function useImportsRemoteEvents({
  markCollectorServiceConnected,
  setCollectorSnapshot,
  setIgnoredAttempts,
  setImports,
  setRunSnapshot,
}: UseImportsRemoteEventsArgs) {
  const {
    lastScriptCompileUpdate,
    tradingviewCollectorUpdate,
    tradingviewRunUpdate,
    lastTradingViewImportUpsert,
    lastTradingViewIgnoredAttemptUpsert,
  } = useAppEventsStore(
    (state) => ({
      lastScriptCompileUpdate: state.lastScriptCompileUpdate,
      tradingviewCollectorUpdate: state.lastTradingViewCollectorUpdate,
      tradingviewRunUpdate: state.lastTradingViewRunUpdate,
      lastTradingViewImportUpsert: state.lastTradingViewImportUpsert,
      lastTradingViewIgnoredAttemptUpsert: state.lastTradingViewIgnoredAttemptUpsert,
    }),
    shallow,
  )

  useEffect(() => {
    if (!tradingviewCollectorUpdate) return
    setCollectorSnapshot(tradingviewCollectorUpdate)
    markCollectorServiceConnected()
  }, [markCollectorServiceConnected, setCollectorSnapshot, tradingviewCollectorUpdate])

  useEffect(() => {
    if (!tradingviewRunUpdate) return
    setRunSnapshot(tradingviewRunUpdate)
  }, [setRunSnapshot, tradingviewRunUpdate])

  useEffect(() => {
    if (!lastScriptCompileUpdate) return
    setImports((current) =>
      current.map((item) => mergeCompileStatusIntoImport(item, lastScriptCompileUpdate)),
    )
  }, [lastScriptCompileUpdate, setImports])

  useEffect(() => {
    if (!lastTradingViewImportUpsert) return
    setImports((current) => upsertImportedStrategy(current, lastTradingViewImportUpsert.item))
  }, [lastTradingViewImportUpsert, setImports])

  useEffect(() => {
    if (!lastTradingViewIgnoredAttemptUpsert) return
    setIgnoredAttempts((current) =>
      upsertIgnoredAttempt(current, lastTradingViewIgnoredAttemptUpsert.item),
    )
  }, [lastTradingViewIgnoredAttemptUpsert, setIgnoredAttempts])
}
