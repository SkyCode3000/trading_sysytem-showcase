import { ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BotResponse, InputSchemaItem, ScriptSummaryResponse } from '../lib/api'
import { useI18n } from '../i18n'
import { api } from '../lib/api'
import { applyInferredInputTitles } from '../lib/pineInputs'
import { loadSymbols, loadTimeframes, peekCachedTimeframes } from '../lib/marketMetadata'
import {
  loadScript,
  loadScripts,
  loadScriptsByIds,
  peekCachedScripts,
} from '../lib/scriptCatalog'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { BotBuilderInputsPanel } from './botBuilder/BotBuilderInputsPanel'
import { BotBuilderSidePanel } from './botBuilder/BotBuilderSidePanel'
import {
  DEFAULT_SYMBOL,
  DEFAULT_TIMEFRAME,
  normalizeSeedInputs,
  parseHistoryLimit,
  pickerButtonClassName,
} from './botBuilder/botBuilderHelpers'
import type { BotBuilderSeed } from './botBuilder/botBuilderTypes'
import ScriptSearchModal from './ScriptSearchModal'
import SymbolSearchModal from './SymbolSearchModal'
import Button from './ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

export type { BotBuilderSeed } from './botBuilder/botBuilderTypes'
const BOT_BUILDER_SCRIPT_LIMIT = 200
const STRATEGY_SCRIPT_KINDS = ['strategy'] as const

const isStrategyScript = (script: Pick<ScriptSummaryResponse, 'kind'>) =>
  (script.kind ?? '').toLowerCase() === 'strategy'

type BotBuilderPanelProps = {
  seed?: BotBuilderSeed | null
  onCreated: (bot: BotResponse) => void
  onCancel: () => void
}

export default function BotBuilderPanel({ seed, onCreated, onCancel }: BotBuilderPanelProps) {
  const { t } = useI18n()
  const {
    lastOpenedScriptId,
    setLastOpenedScriptId,
  } = useBotWorkspaceStore((state) => ({
    lastOpenedScriptId: state.lastOpenedScriptId,
    setLastOpenedScriptId: state.setLastOpenedScriptId,
  }))
  const initialLastOpenedScriptIdRef = useRef(lastOpenedScriptId)
  const [scripts, setScripts] = useState<ScriptSummaryResponse[]>(() =>
    (peekCachedScripts() ?? []).filter(isStrategyScript),
  )
  const [symbols, setSymbols] = useState<string[]>([])
  const [availableInputTimeframes, setAvailableInputTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? [],
  )
  const [scriptId, setScriptId] = useState<string | null>(
    seed?.scriptId ?? initialLastOpenedScriptIdRef.current ?? null
  )
  const [symbol, setSymbol] = useState<string>(seed?.symbol ?? DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<string>(seed?.timeframe ?? DEFAULT_TIMEFRAME)
  const [historyLimit, setHistoryLimit] = useState<number>(() => parseHistoryLimit(seed))
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [inputValues, setInputValues] = useState<Record<string, unknown>>({})
  const [isLoadingSetup, setIsLoadingSetup] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [scriptIsStrategy, setScriptIsStrategy] = useState(true)
  const [showScriptModal, setShowScriptModal] = useState(false)
  const [showSymbolModal, setShowSymbolModal] = useState(false)

  const seedInputsRef = useRef<Record<string, unknown>>(normalizeSeedInputs(seed))
  const seedScriptIdRef = useRef<string | null>(seed?.scriptId ?? null)
  const inputValuesScriptIdRef = useRef<string | null>(null)

  const selectedScript = useMemo(
    () => scripts.find((script) => script.id === scriptId) ?? null,
    [scripts, scriptId],
  )

  const timeframeOptions = useMemo(
    () =>
      availableInputTimeframes.length > 0
        ? availableInputTimeframes
        : ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '6h', '8h', '12h', '1d', '3d', '1w', '1M'],
    [availableInputTimeframes],
  )

  useEffect(() => {
    let cancelled = false

    const loadSetup = async () => {
      setIsLoadingSetup(true)
      try {
        const [loadedScripts, symbolsRes, timeframesRes] = await Promise.all([
          loadScripts({
            kind: 'strategy',
            maxAgeMs: 60_000,
            limit: BOT_BUILDER_SCRIPT_LIMIT,
          }),
          loadSymbols({ maxAgeMs: 60_000 }),
          loadTimeframes({ maxAgeMs: 60_000 }).catch(() => peekCachedTimeframes() ?? []),
        ])
        const preferredScriptId = seedScriptIdRef.current ?? initialLastOpenedScriptIdRef.current
        const restoredScripts =
          preferredScriptId && !loadedScripts.some((script) => script.id === preferredScriptId)
            ? (await loadScriptsByIds([preferredScriptId]).catch(() => [])).filter(isStrategyScript)
            : []
        const scriptsRes = [
          ...restoredScripts,
          ...loadedScripts.filter(
            (script) => !restoredScripts.some((restored) => restored.id === script.id),
          ),
        ].filter(isStrategyScript)

        if (cancelled) return

        setScripts(scriptsRes)
        setSymbols(symbolsRes)
        setAvailableInputTimeframes(timeframesRes)

        setScriptId((current) => {
          if (current && scriptsRes.some((script) => script.id === current)) {
            return current
          }
          const initialLastOpenedScriptId = initialLastOpenedScriptIdRef.current
          if (
            initialLastOpenedScriptId &&
            scriptsRes.some((script) => script.id === initialLastOpenedScriptId)
          ) {
            return initialLastOpenedScriptId
          }
          return scriptsRes[0]?.id ?? null
        })

        if (symbolsRes.length > 0) {
          setSymbol((current) => (symbolsRes.includes(current) ? current : symbolsRes[0]))
        }

        setTimeframe((current) =>
          timeframesRes.length > 0 && !timeframesRes.includes(current) ? timeframesRes[0] : current,
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('botBuilder.error.loadData'))
        }
      } finally {
        if (!cancelled) {
          setIsLoadingSetup(false)
        }
      }
    }

    void loadSetup()
    return () => {
      cancelled = true
    }
  }, [t])

  useEffect(() => {
    if (!scriptId) return
    setLastOpenedScriptId(scriptId)
  }, [setLastOpenedScriptId, scriptId])

  useEffect(() => {
    let cancelled = false

    const loadInputs = async () => {
      if (!selectedScript) {
        setInputSchema([])
        setInputValues({})
        inputValuesScriptIdRef.current = null
        setScriptIsStrategy(true)
        return
      }

      setIsLoadingInputs(true)
      setError(null)

      try {
        const script = await loadScript(selectedScript.id)
        const response = await api.extractInputs(script.code)
        if (cancelled) return

        const labeledInputs = applyInferredInputTitles(response.inputs, script.code)
        setInputSchema(labeledInputs)
        const defaults = Object.fromEntries(labeledInputs.map((input) => [input.id, input.default_value]))
        const seedAppliesToSelectedScript = selectedScript.id === seedScriptIdRef.current
        const seedInputs = seedAppliesToSelectedScript ? seedInputsRef.current : {}
        setInputValues((currentValues) => {
          const preserveCurrentValues =
            !seedAppliesToSelectedScript && inputValuesScriptIdRef.current === selectedScript.id
          return {
            ...defaults,
            ...(preserveCurrentValues ? currentValues : {}),
            ...seedInputs,
          }
        })
        inputValuesScriptIdRef.current = selectedScript.id
        if (seedAppliesToSelectedScript) {
          seedInputsRef.current = {}
          seedScriptIdRef.current = null
        }

        if (!response.is_strategy) {
          setError(t('botBuilder.error.notStrategy'))
          setScriptIsStrategy(false)
        } else {
          setScriptIsStrategy(true)
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : t('botBuilder.error.loadInputs'))
        }
      } finally {
        if (!cancelled) {
          setIsLoadingInputs(false)
        }
      }
    }

    void loadInputs()
    return () => {
      cancelled = true
    }
  }, [selectedScript, t])

  const updateInputValue = (id: string, value: unknown) => {
    setInputValues((previous) => ({ ...previous, [id]: value }))
  }

  const handleCreate = async () => {
    if (!scriptId) {
      setError(t('botBuilder.error.selectScript'))
      return
    }
    if (!scriptIsStrategy) {
      setError(t('botBuilder.error.notStrategy'))
      return
    }

    setIsCreating(true)
    setError(null)
    try {
      const bot = await api.createBot({
        script_id: scriptId,
        symbol,
        timeframe,
        mode: 'strategy',
        config: {
          inputs: inputValues,
          history_limit: historyLimit,
        },
      })
      onCreated(bot)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('botBuilder.error.createBot'))
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">
              {seed ? t('botBuilder.newFromSetup') : t('botBuilder.newBot')}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={isCreating} className="rounded-full">
            {t('common.close')}
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">{t('botBuilder.scriptSource')}</PanelTitle>
                </PanelHeader>
                <PanelContent className="px-4 py-4">
                  <button
                    type="button"
                    onClick={() => setShowScriptModal(true)}
                    className={pickerButtonClassName}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {selectedScript?.name ?? t('botBuilder.selectScript')}
                      </div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {selectedScript ? t('botBuilder.savedScript') : t('botBuilder.chooseScript')}
                      </div>
                    </div>
                    <ChevronRight size={15} className="text-muted-foreground transition group-hover:text-foreground" />
                  </button>
                </PanelContent>
              </Panel>

              <BotBuilderInputsPanel
                availableInputTimeframes={availableInputTimeframes}
                inputSchema={inputSchema}
                inputValues={inputValues}
                isLoadingInputs={isLoadingInputs}
                isLoadingSetup={isLoadingSetup}
                onInputValueChange={updateInputValue}
                symbols={symbols}
              />
            </div>

            <BotBuilderSidePanel
              error={error}
              historyLimit={historyLimit}
              inputCount={inputSchema.length}
              isCreating={isCreating}
              isLoadingInputs={isLoadingInputs}
              isLoadingSetup={isLoadingSetup}
              onCancel={onCancel}
              onCreate={handleCreate}
              onOpenSymbolModal={() => setShowSymbolModal(true)}
              setHistoryLimit={setHistoryLimit}
              setTimeframe={setTimeframe}
              scriptIsStrategy={scriptIsStrategy}
              scriptId={scriptId}
              scriptName={selectedScript?.name ?? null}
              symbol={symbol}
              timeframe={timeframe}
              timeframeOptions={timeframeOptions}
            />
          </div>
        </div>
      </div>

      <ScriptSearchModal
        open={showScriptModal}
        scripts={scripts}
        activeScriptId={scriptId}
        allowedKinds={STRATEGY_SCRIPT_KINDS}
        defaultKindFilter="strategy"
        onSelect={(nextScriptId, script) => {
          if (script) {
            setScripts((current) =>
              current.some((item) => item.id === script.id)
                ? current
                : [
                    {
                      id: script.id,
                      name: script.name,
                      kind: script.kind ?? 'strategy',
                      is_public: script.is_public ?? script.isPublic ?? true,
                      version: 0,
                      created_at: 0,
                      updated_at: 0,
                    },
                    ...current,
                  ]
            )
          }
          setScriptId(nextScriptId)
          setShowScriptModal(false)
        }}
        onClose={() => setShowScriptModal(false)}
        title={t('botBuilder.scriptSource')}
      />

      <SymbolSearchModal
        open={showSymbolModal}
        symbols={symbols}
        activeSymbol={symbol}
        onSelect={(nextSymbol) => {
          setSymbol(nextSymbol)
          setShowSymbolModal(false)
        }}
        onClose={() => setShowSymbolModal(false)}
        title={t('botBuilder.selectSymbolTitle')}
      />
    </>
  )
}
