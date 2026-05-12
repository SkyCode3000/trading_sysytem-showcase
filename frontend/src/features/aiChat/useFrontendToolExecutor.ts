import type { Dispatch, SetStateAction } from 'react'
import { useCallback } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import { useAppStore } from '../../store/appStore'
import { buildTradesToolResult } from './aiContextPacking'
import { applyCodePatch, type ApplyCodePatchArgs } from './aiCodePatch'
import {
  buildAiCodeValidationToolResult,
  shouldRevertAiCodeChange,
} from './aiCodeValidation'
import type { Plan, PlanStep } from './types'

interface UseFrontendToolExecutorArgs {
  code: string
  setCode: (code: string) => void
  symbol: string
  timeframe: string
  setCurrentPlan: Dispatch<SetStateAction<Plan | null>>
}

export function useFrontendToolExecutor({
  code,
  setCode,
  symbol,
  timeframe,
  setCurrentPlan,
}: UseFrontendToolExecutorArgs) {
  return useCallback(async (name: string, argsStr: string): Promise<string> => {
    let args: Record<string, unknown> = {}
    try { args = JSON.parse(argsStr) } catch { /* ok */ }

    const applyAndValidateCode = async (
      action: 'set_code' | 'set_code_patch',
      nextCode: string,
      patch?: unknown
    ) => {
      const beforeState = useAppStore.getState()
      const restoreSnapshot = {
        code: beforeState.code,
        result: beforeState.result,
        inputsSchema: beforeState.inputsSchema,
        inputValues: beforeState.inputValues,
        compileLog: beforeState.compileLog,
        compileDiagnostics: beforeState.compileDiagnostics,
        scriptMetadata: beforeState.scriptMetadata,
        engineNotice: beforeState.engineNotice,
        error: beforeState.error,
        irId: beforeState.irId,
        lastCompileKey: beforeState.lastCompileKey,
      }
      const baselineResult = beforeState.aiBacktestContext?.result ?? beforeState.result
      const sym = beforeState.aiBacktestContext?.symbol ?? symbol
      const tf = beforeState.aiBacktestContext?.timeframe ?? timeframe
      setCode(nextCode)
      const validationOk = await runBacktest({
        symbol: sym,
        timeframe: tf,
        historyScope: 'loaded',
        code: nextCode,
        forceCompile: true,
        silent: true,
      })
      const afterState = useAppStore.getState()
      const report = buildAiCodeValidationToolResult({
        action,
        baselineResult,
        candidateResult: validationOk ? afterState.result : null,
        code: nextCode,
        diagnostics: afterState.compileDiagnostics,
        patch,
        symbol: sym,
        timeframe: tf,
        validationOk,
      })

      let verdict: string | undefined
      try {
        verdict = (JSON.parse(report) as { validation?: { verdict?: string } }).validation?.verdict
      } catch {
        return report
      }

      if (!validationOk || !shouldRevertAiCodeChange(verdict)) {
        return report
      }

      const latestState = useAppStore.getState()
      latestState.setCode(restoreSnapshot.code)
      latestState.setResult(restoreSnapshot.result)
      latestState.setInputsSchema(restoreSnapshot.inputsSchema)
      latestState.setInputValues(restoreSnapshot.inputValues)
      latestState.setCompileLog(restoreSnapshot.compileLog)
      latestState.setCompileDiagnostics(restoreSnapshot.compileDiagnostics)
      latestState.setScriptMetadata(restoreSnapshot.scriptMetadata)
      latestState.setEngineNotice(restoreSnapshot.engineNotice)
      latestState.setError(restoreSnapshot.error)
      latestState.setIrId(restoreSnapshot.irId)
      latestState.setLastCompileKey(restoreSnapshot.lastCompileKey)

      return buildAiCodeValidationToolResult({
        action,
        baselineResult,
        candidateResult: afterState.result,
        code: nextCode,
        codeAppliedToEditor: false,
        diagnostics: afterState.compileDiagnostics,
        patch,
        revertReason: `validation_verdict_${verdict}`,
        revertedToPreviousCode: true,
        symbol: sym,
        timeframe: tf,
        validationOk,
      })
    }

    switch (name) {
      case 'get_current_code':
        return code || '// No code in editor'

      case 'set_code': {
        const newCode = args.code as string
        if (!newCode) {
          return JSON.stringify({
            status: 'error',
            error: 'empty_code',
          })
        }
        return applyAndValidateCode('set_code', newCode)
      }

      case 'set_code_patch': {
        const currentCode = useAppStore.getState().code
        const result = applyCodePatch(currentCode, args as ApplyCodePatchArgs)
        if (!result.ok) return result.message
        let patch: unknown
        try { patch = JSON.parse(result.message) } catch { patch = { status: 'ok' } }
        return applyAndValidateCode('set_code_patch', result.code, patch)
      }

      case 'run_backtest': {
        const sym = (args.symbol as string) || symbol
        const tf = (args.timeframe as string) || timeframe
        try {
          const currentCode = useAppStore.getState().code
          await runBacktest({ symbol: sym, timeframe: tf, historyScope: 'loaded', code: currentCode, forceCompile: true })
          const result = useAppStore.getState().result
          const metrics = result?.metrics
          if (!result) return 'Backtest complete. No result data available.'
          if (!metrics) {
            const trades = result.trades?.length ?? 0
            return `Backtest complete. Trades executed: ${trades}. No summary metrics returned - strategy may have 0 trades due to entry conditions not being met on this symbol/timeframe. Consider adjusting entry conditions or trying a different timeframe.`
          }
          return `Backtest complete: Net Profit ${metrics.netProfit?.toFixed(2)}, Return ${metrics.netProfitPercent?.toFixed(2)}%, Trades ${metrics.totalTrades}, Win Rate ${(metrics.winRate ?? 0).toFixed(1)}%, PF ${metrics.profitFactor?.toFixed(2)}, Max DD ${metrics.maxDrawdownPercent?.toFixed(2)}%`
        } catch (error: unknown) {
          return `Backtest failed: ${error instanceof Error ? error.message : String(error)}`
        }
      }

      case 'get_backtest_results': {
        const state = useAppStore.getState()
        const result = state.aiBacktestContext?.result ?? state.result
        if (!result) return 'No backtest results available. Run a backtest first.'
        const metrics = result.metrics
        if (!metrics) {
          return JSON.stringify({
            total_trades: result.trades?.length ?? 0,
            note: 'metrics unavailable - 0 trades or strategy did not generate entries',
          }, null, 2)
        }
        return JSON.stringify({
          symbol: state.aiBacktestContext?.symbol ?? state.symbol,
          timeframe: state.aiBacktestContext?.timeframe ?? state.timeframe,
          range: state.aiBacktestContext?.rangeLabel ?? null,
          net_profit: metrics.netProfit,
          net_profit_percent: metrics.netProfitPercent,
          total_trades: metrics.totalTrades,
          winning_trades: metrics.winningTrades,
          losing_trades: metrics.losingTrades,
          win_rate: metrics.winRate,
          profit_factor: metrics.profitFactor,
          max_drawdown: metrics.maxDrawdown,
          max_drawdown_percent: metrics.maxDrawdownPercent,
        }, null, 2)
      }

      case 'get_trades': {
        const state = useAppStore.getState()
        const trades = (state.aiBacktestContext?.result ?? state.result)?.trades
        if (!trades || trades.length === 0) return 'No trades available.'
        return buildTradesToolResult(trades)
      }

      case 'create_plan': {
        const title = (args.title as string) || 'Plan'
        const rawSteps = (args.steps as { title: string; status?: string }[]) || []
        const plan: Plan = {
          title,
          steps: rawSteps.map((step) => ({
            title: step.title,
            status: (step.status as PlanStep['status']) || 'pending',
          })),
        }
        setCurrentPlan(plan)
        return JSON.stringify({ _plan: plan })
      }

      case 'update_plan': {
        const updates = (args.updates as { step_index: number; status: string }[]) || []
        let updatedPlan: Plan | null = null
        setCurrentPlan((previous) => {
          if (!previous) return previous
          const nextSteps = [...previous.steps]
          for (const update of updates) {
            if (update.step_index >= 0 && update.step_index < nextSteps.length) {
              nextSteps[update.step_index] = {
                ...nextSteps[update.step_index],
                status: update.status as PlanStep['status'],
              }
            }
          }
          updatedPlan = { ...previous, steps: nextSteps }
          return updatedPlan
        })
        return JSON.stringify({ _plan: updatedPlan })
      }

      default:
        return `Unknown tool: ${name}`
    }
  }, [code, setCode, symbol, timeframe, setCurrentPlan])
}
