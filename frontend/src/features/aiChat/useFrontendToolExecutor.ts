import type { Dispatch, SetStateAction } from 'react'
import { useCallback } from 'react'
import type { Diagnostic } from '../../lib/apiTypes'
import { runBacktest } from '../../lib/backtestRunner'
import { useAppStore } from '../../store/appStore'
import { buildTradesToolResult } from './aiContextPacking'
import { applyCodePatch, type ApplyCodePatchArgs } from './aiCodePatch'
import { buildAiCodeValidationToolResult } from './aiCodeValidation'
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
      const previousReview = beforeState.aiCodeReview
      const beforeCode = previousReview?.afterCode === beforeState.code
        ? previousReview.beforeCode
        : beforeState.code
      const baselineResult = beforeState.aiBacktestContext?.result ?? beforeState.result
      const sym = beforeState.aiBacktestContext?.symbol ?? symbol
      const tf = beforeState.aiBacktestContext?.timeframe ?? timeframe
      if (nextCode === beforeState.code) {
        return JSON.stringify({
          status: 'error',
          error: 'no_code_changes',
          hint: 'The proposed editor update produced identical code. Read the current code and retry with a real code change.',
        })
      }
      const reviewId = `ai-code-${Date.now()}`
      const createdAt = Date.now()
      setCode(nextCode)
      useAppStore.getState().setAiCodeReview({
        id: reviewId,
        action,
        beforeCode,
        afterCode: nextCode,
        validationStatus: 'validating',
        validationVerdict: null,
        rollbackSuggested: false,
        symbol: sym,
        timeframe: tf,
        createdAt,
      })
      let validationOk = false
      let validationError: unknown
      try {
        validationOk = await runBacktest({
          symbol: sym,
          timeframe: tf,
          historyScope: 'loaded',
          code: nextCode,
          forceCompile: true,
          silent: true,
        })
      } catch (error) {
        validationError = error
      }
      const afterState = useAppStore.getState()
      const diagnostics: Diagnostic[] = afterState.compileDiagnostics.length > 0
        ? afterState.compileDiagnostics
        : validationError
          ? [{
              severity: 'error',
              line: 1,
              col: 1,
              message: validationError instanceof Error ? validationError.message : String(validationError),
            }]
          : afterState.compileDiagnostics
      const toolResult = buildAiCodeValidationToolResult({
        action,
        baselineResult,
        candidateResult: validationOk ? afterState.result : null,
        code: nextCode,
        diagnostics,
        patch,
        symbol: sym,
        timeframe: tf,
        validationOk,
      })
      let parsed: {
        rollback_suggested?: boolean
        validation?: { status?: string | null; verdict?: string | null }
      } = {}
      try {
        parsed = JSON.parse(toolResult)
      } catch {
        // Keep the review available even if the compact tool payload changes shape.
      }
      useAppStore.getState().setAiCodeReview({
        id: reviewId,
        action,
        beforeCode,
        afterCode: nextCode,
        validationStatus: parsed.validation?.status ?? null,
        validationVerdict: parsed.validation?.verdict ?? null,
        rollbackSuggested: parsed.rollback_suggested ?? false,
        symbol: sym,
        timeframe: tf,
        createdAt,
      })
      return toolResult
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

      case 'switch_chart': {
        const requestedSymbol = typeof args.symbol === 'string' ? args.symbol.trim().toUpperCase() : ''
        const requestedTimeframe = typeof args.timeframe === 'string' ? args.timeframe.trim() : ''
        if (!requestedSymbol) {
          return JSON.stringify({ status: 'error', error: 'missing_symbol' })
        }
        const state = useAppStore.getState()
        state.setSymbol(requestedSymbol)
        if (requestedTimeframe) {
          state.setTimeframe(requestedTimeframe)
        }
        const nextState = useAppStore.getState()
        return JSON.stringify({
          status: 'ok',
          symbol: nextState.symbol,
          timeframe: nextState.timeframe,
        })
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
