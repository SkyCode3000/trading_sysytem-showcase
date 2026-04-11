import { ChevronRight } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BotResponse, InputSchemaItem, ScriptSummaryResponse } from '../lib/api'
import { api } from '../lib/api'
import { loadSymbols, loadTimeframes, peekCachedTimeframes } from '../lib/marketMetadata'
import { loadScript, loadScripts, peekCachedScripts } from '../lib/strategyCatalog'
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
import ScriptSearchModal from './StrategySearchModal'
import SymbolSearchModal from './SymbolSearchModal'
import Button from './ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

export type { BotBuilderSeed } from './botBuilder/botBuilderTypes'

type BotBuilderPanelProps = {
  seed?: BotBuilderSeed | null
  onCreated: (bot: BotResponse) => void
  onCancel: () => void
}

export default function BotBuilderPanel({ seed, onCreated, onCancel }: BotBuilderPanelProps) {
  const [strategies, setStrategies] = useState<ScriptSummaryResponse[]>(() => peekCachedScripts() ?? [])
  const [symbols, setSymbols] = useState<string[]>([])
  const [availableInputTimeframes, setAvailableInputTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? [],
  )
  const [strategyId, setStrategyId] = useState<string | null>(seed?.strategyId ?? null)
  const [symbol, setSymbol] = useState<string>(seed?.symbol ?? DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState<string>(seed?.timeframe ?? DEFAULT_TIMEFRAME)
  const [historyLimit, setHistoryLimit] = useState<number>(() => parseHistoryLimit(seed))
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [inputValues, setInputValues] = useState<Record<string, unknown>>({})
  const [isLoadingSetup, setIsLoadingSetup] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [isCreating, setIsCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showStrategyModal, setShowStrategyModal] = useState(false)
  const [showSymbolModal, setShowSymbolModal] = useState(false)

  const seedInputsRef = useRef<Record<string, unknown>>(normalizeSeedInputs(seed))
  const seedStrategyIdRef = useRef<string | null>(seed?.strategyId ?? null)

  const selectedStrategy = useMemo(
    () => strategies.find((strategy) => strategy.id === strategyId) ?? null,
    [strategies, strategyId],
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
        const [strategiesRes, symbolsRes, timeframesRes] = await Promise.all([
          loadScripts({ maxAgeMs: 60_000 }),
          loadSymbols({ maxAgeMs: 60_000 }),
          loadTimeframes({ maxAgeMs: 60_000 }).catch(() => peekCachedTimeframes() ?? []),
        ])

        if (cancelled) return

        setStrategies(strategiesRes)
        setSymbols(symbolsRes)
        setAvailableInputTimeframes(timeframesRes)

        setStrategyId((current) => {
          if (current && strategiesRes.some((strategy) => strategy.id === current)) {
            return current
          }
          return strategiesRes[0]?.id ?? null
        })

        if (symbolsRes.length > 0) {
          setSymbol((current) => (symbolsRes.includes(current) ? current : symbolsRes[0]))
        }

        setTimeframe((current) =>
          timeframesRes.length > 0 && !timeframesRes.includes(current) ? timeframesRes[0] : current,
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load bot builder data')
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
  }, [])

  useEffect(() => {
    let cancelled = false

    const loadInputs = async () => {
      if (!selectedStrategy) {
        setInputSchema([])
        setInputValues({})
        return
      }

      setIsLoadingInputs(true)
      setError(null)

      try {
        const script = await loadScript(selectedStrategy.id)
        const response = await api.extractInputs(script.code)
        if (cancelled) return

        setInputSchema(response.inputs)
        const defaults = Object.fromEntries(response.inputs.map((input) => [input.id, input.default_value]))
        const nextValues =
          selectedStrategy.id === seedStrategyIdRef.current
            ? { ...defaults, ...seedInputsRef.current }
            : defaults

        seedInputsRef.current = {}
        seedStrategyIdRef.current = null
        setInputValues(nextValues)

        if (!response.is_strategy) {
          setError('Selected script is not a strategy. Bot entries will be ignored.')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load script inputs')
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
  }, [selectedStrategy])

  const updateInputValue = (id: string, value: unknown) => {
    setInputValues((previous) => ({ ...previous, [id]: value }))
  }

  const handleCreate = async () => {
    if (!strategyId) {
      setError('Select a strategy first.')
      return
    }

    setIsCreating(true)
    setError(null)
    try {
      const bot = await api.createBot({
        strategy_id: strategyId,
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
      setError(err instanceof Error ? err.message : 'Failed to create bot')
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
              {seed ? 'New Bot From Setup' : 'New Bot'}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={isCreating} className="rounded-full">
            Close
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="space-y-4">
              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Script source</PanelTitle>
                </PanelHeader>
                <PanelContent className="px-4 py-4">
                  <button
                    type="button"
                    onClick={() => setShowStrategyModal(true)}
                    className={pickerButtonClassName}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">
                        {selectedStrategy?.name ?? 'Select script'}
                      </div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {selectedStrategy ? 'Saved script' : 'Choose the script that drives this bot'}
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
              strategyId={strategyId}
              strategyName={selectedStrategy?.name ?? null}
              symbol={symbol}
              timeframe={timeframe}
              timeframeOptions={timeframeOptions}
            />
          </div>
        </div>
      </div>

      <ScriptSearchModal
        open={showStrategyModal}
        strategies={strategies}
        activeStrategyId={strategyId}
        onSelect={(nextStrategyId) => {
          setStrategyId(nextStrategyId)
          setShowStrategyModal(false)
        }}
        onClose={() => setShowStrategyModal(false)}
        title="Script source"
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
        title="Select Symbol"
      />
    </>
  )
}