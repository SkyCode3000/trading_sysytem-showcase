import { useMemo } from 'react'
import { shallow } from 'zustand/shallow'
import { useAppStore } from '../../store/appStore'
import { useBotDraftStore } from '../../store/botDraftStore'

const isStrategyScript = (script: { kind?: string | null }) =>
  (script.kind ?? '').toLowerCase() === 'strategy'

export default function useGridOptimizerAppBindings() {
  const {
    scripts,
    setCode,
    setCurrentScript,
    setInputValues,
    setSymbol,
    setTimeframe,
  } = useAppStore(
    (state) => ({
      scripts: state.scripts,
      setCode: state.setCode,
      setCurrentScript: state.setCurrentScript,
      setInputValues: state.setInputValues,
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
    }),
    shallow,
  )
  const setBotDraft = useBotDraftStore((state) => state.setDraft)
  const strategyScripts = useMemo(() => scripts.filter(isStrategyScript), [scripts])

  return {
    scripts: strategyScripts,
    setBotDraft,
    setCode,
    setCurrentScript,
    setInputValues,
    setSymbol,
    setTimeframe,
  }
}
