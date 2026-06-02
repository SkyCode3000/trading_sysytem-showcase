import { useEffect, useRef, useState } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import {
  loadScript,
  loadScripts,
  peekCachedScripts,
  toScriptListItem,
  toScriptListItems,
} from '../../lib/scriptCatalog'
import type { WorkspaceTab } from '../../lib/userSettings'
import { useAppStore, type SavedScript } from '../../store/appStore'

const STARTUP_SCRIPT_LIMIT = 200

const mergeScriptLists = (incoming: SavedScript[], current: SavedScript[]) => {
  const incomingIds = new Set(incoming.map((script) => script.id))
  const currentById = new Map(current.map((script) => [script.id, script]))
  const mergedIncoming = incoming.map((script) => {
    const existing = currentById.get(script.id)
    return existing && !script.code && existing.code
      ? { ...script, code: existing.code }
      : script
  })
  const localOnly = current.filter((script) => !incomingIds.has(script.id))
  return [...mergedIncoming, ...localOnly]
}

type UseHeaderScriptsArgs = {
  activeTab: WorkspaceTab
  code: string
  currentScriptId: string | null
  setCode: (code: string) => void
  setCurrentScript: (script: SavedScript | null) => void
  setScripts: (scripts: SavedScript[]) => void
  symbol: string
  timeframe: string
}

export const useHeaderScripts = ({
  activeTab,
  code,
  currentScriptId,
  setCode,
  setCurrentScript,
  setScripts,
  symbol,
  timeframe,
}: UseHeaderScriptsArgs) => {
  const prevSymbol = useRef(symbol)
  const prevTimeframe = useRef(timeframe)
  const prevScriptId = useRef(currentScriptId)
  const pendingScriptAutoRun = useRef(false)
  const hasAutoRun = useRef(false)
  const [scriptsReady, setScriptsReady] = useState(false)

  useEffect(() => {
    if (currentScriptId !== prevScriptId.current) {
      prevScriptId.current = currentScriptId
      pendingScriptAutoRun.current = Boolean(currentScriptId)
      hasAutoRun.current = false
    }
  }, [currentScriptId])

  useEffect(() => {
    if (activeTab !== 'studio') return

    const shouldInterruptForScript = pendingScriptAutoRun.current
    if (useAppStore.getState().isLoading && !shouldInterruptForScript) {
      hasAutoRun.current = true
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe
      return
    }

    const symbolChanged = prevSymbol.current !== symbol
    const timeframeChanged = prevTimeframe.current !== timeframe
    const shouldRun = !hasAutoRun.current || symbolChanged || timeframeChanged

    if (!scriptsReady || !shouldRun || !code) return

    const timer = window.setTimeout(() => {
      hasAutoRun.current = true
      pendingScriptAutoRun.current = false
      prevSymbol.current = symbol
      prevTimeframe.current = timeframe
      void runBacktest({
        symbol,
        timeframe,
        historyScope: 'loaded',
        background: !shouldInterruptForScript,
      })
    }, 180)

    return () => window.clearTimeout(timer)
  }, [activeTab, scriptsReady, symbol, timeframe, code, currentScriptId])

  useEffect(() => {
    let cancelled = false
    const applyScripts = (list: SavedScript[]) => {
      setScripts(mergeScriptLists(list, useAppStore.getState().scripts))
    }

    const restoreLastOpenedScript = async () => {
      const latestState = useAppStore.getState()
      if (latestState.currentScript || !latestState.lastOpenedScriptId) return

      const script = await loadScript(latestState.lastOpenedScriptId)
      if (cancelled) return
      setCurrentScript(toScriptListItem(script))
      setCode(script.code)
    }

    const cached = peekCachedScripts()
    if (cached) {
      applyScripts(toScriptListItems(cached))
      void restoreLastOpenedScript()
      setScriptsReady(true)
    } else {
      setScriptsReady(false)
    }

    void loadScripts({ maxAgeMs: 60 * 1000, limit: STARTUP_SCRIPT_LIMIT })
      .then((list) => {
        if (cancelled) return
        applyScripts(toScriptListItems(list))
        return restoreLastOpenedScript()
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setScriptsReady(true)
        }
      })

    return () => {
      cancelled = true
    }
  }, [setCode, setCurrentScript, setScripts])
}
