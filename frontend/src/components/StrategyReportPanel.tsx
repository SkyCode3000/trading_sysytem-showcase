import { useState, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { ChevronDown, Info } from 'lucide-react'

export default function StrategyReportPanel() {
  const [activeTab, setActiveTab] = useState<'report' | 'trading'>('report')
  const [subTab, setSubTab] = useState<'metrics' | 'trades'>('metrics')
  
  const { result, currentStrategy } = useAppStore(
    (state) => ({
      result: state.result,
      currentStrategy: state.currentStrategy,
    }),
    shallow
  )

  const metrics = result?.metrics
  const trades = result?.trades || []
  const equityCurve = result?.equityCurve

  const equityOption = useMemo(() => {
    if (!equityCurve || equityCurve.length === 0) return null
    const isUp = equityCurve[equityCurve.length - 1] >= equityCurve[0]
    return {
      backgroundColor: 'transparent',
      animation: false,
      grid: { left: 50, right: 20, top: 20, bottom: 30 },
      xAxis: { 
        type: 'category', 
        show: true,
        data: equityCurve.map((_: number, i: number) => i),
        axisLine: { lineStyle: { color: '#2A2E39' } },
        axisLabel: { show: false },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#2A2E39' } },
        axisLine: { show: false },
        axisLabel: { fontSize: 10, color: '#787B86' },
      },
      series: [
        {
          type: 'line',
          data: equityCurve,
          smooth: false,
          lineStyle: { color: isUp ? '#26A69A' : '#EF5350', width: 1.5 },
          areaStyle: { 
            color: {
              type: 'linear',
              x: 0, y: 0, x2: 0, y2: 1,
              colorStops: [
                { offset: 0, color: isUp ? 'rgba(38, 166, 154, 0.3)' : 'rgba(239, 83, 80, 0.3)' },
                { offset: 1, color: isUp ? 'rgba(38, 166, 154, 0.05)' : 'rgba(239, 83, 80, 0.05)' },
              ]
            }
          },
          showSymbol: false,
        },
      ],
    }
  }, [equityCurve])

  const formatNumber = (num: number, decimals = 2) => {
    return num.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  }

  const formatPercent = (num: number) => {
    const sign = num >= 0 ? '+' : ''
    return `${sign}${num.toFixed(2)}%`
  }

  return (
    <div className="h-full flex flex-col bg-[#0D0E12]">
      {/* Header tabs */}
      <div className="flex items-center border-b border-[#1E222D] px-2 bg-[#131722]">
        <button
          onClick={() => setActiveTab('report')}
          className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
            activeTab === 'report' 
              ? 'text-[#D1D4DC] border-[#2962FF]' 
              : 'text-[#787B86] border-transparent hover:text-[#D1D4DC]'
          }`}
        >
          Strategy Report
        </button>
        <button
          onClick={() => setActiveTab('trading')}
          className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
            activeTab === 'trading' 
              ? 'text-[#D1D4DC] border-[#2962FF]' 
              : 'text-[#787B86] border-transparent hover:text-[#D1D4DC]'
          }`}
        >
          Trading Panel
        </button>
      </div>

      {activeTab === 'report' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Strategy selector row */}
          <div className="flex items-center gap-4 px-3 py-1.5 border-b border-[#1E222D] bg-[#0D0E12]">
            <button className="flex items-center gap-1 text-xs text-[#D1D4DC] hover:text-white">
              <span>{currentStrategy?.name || 'SMA Crossover'}</span>
              <ChevronDown size={14} />
            </button>
            <span className="text-xs text-[#787B86]">Jan 1, 2023 — Jan 22, 2026</span>
          </div>

          {/* Sub tabs */}
          <div className="flex items-center gap-1 px-3 py-1 border-b border-[#1E222D] bg-[#0D0E12]">
            <button
              onClick={() => setSubTab('metrics')}
              className={`px-2.5 py-1 text-xs rounded ${
                subTab === 'metrics' 
                  ? 'bg-[#2A2E39] text-[#D1D4DC]' 
                  : 'text-[#787B86] hover:text-[#D1D4DC]'
              }`}
            >
              Metrics
            </button>
            <button
              onClick={() => setSubTab('trades')}
              className={`px-2.5 py-1 text-xs rounded ${
                subTab === 'trades' 
                  ? 'bg-[#2A2E39] text-[#D1D4DC]' 
                  : 'text-[#787B86] hover:text-[#D1D4DC]'
              }`}
            >
              List of trades
            </button>
          </div>

          {subTab === 'metrics' && (
            <div className="flex-1 flex min-h-0 overflow-hidden">
              {/* Metrics cards */}
              <div className="flex items-start gap-4 p-2 border-r border-[#1E222D]">
                <MetricCard 
                  label="Total P&L" 
                  value={metrics ? `$${formatNumber(metrics.netProfit)}` : '—'}
                  subValue={metrics ? formatPercent(metrics.netProfitPercent) : ''}
                  isPositive={metrics ? metrics.netProfit >= 0 : true}
                />
                <MetricCard 
                  label="Max equity drawdown" 
                  value={metrics ? `$${formatNumber(metrics.maxDrawdown)}` : '—'}
                  subValue={metrics ? formatPercent(-metrics.maxDrawdownPercent) : ''}
                  isPositive={false}
                />
                <MetricCard 
                  label="Total trades" 
                  value={metrics?.totalTrades?.toString() || '0'}
                />
                <MetricCard 
                  label="Profitable trades" 
                  value={metrics ? `${metrics.winRate.toFixed(1)}%` : '—'}
                  subValue={metrics ? `${metrics.winningTrades}/${metrics.totalTrades}` : ''}
                  isPositive={true}
                />
                <MetricCard 
                  label="Profit factor" 
                  value={metrics ? formatNumber(metrics.profitFactor) : '—'}
                />
              </div>

              {/* Equity chart */}
              <div className="flex-1 flex flex-col min-w-0 p-2">
                <div className="text-xs text-[#787B86] mb-1">Equity chart</div>
                {equityOption ? (
                  <div className="flex-1 min-h-0">
                    <ReactECharts 
                      option={equityOption} 
                      style={{ height: '100%', width: '100%' }} 
                      opts={{ renderer: 'canvas' }} 
                    />
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-[#787B86] text-xs">
                    Run backtest to see equity chart
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === 'trades' && (
            <div className="flex-1 overflow-auto p-2">
              {trades.length === 0 ? (
                <div className="flex items-center justify-center h-full text-[#787B86] text-xs">
                  No trades recorded
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-[#0D0E12]">
                    <tr className="text-left text-[#787B86]">
                      <th className="pb-1.5 font-normal">#</th>
                      <th className="pb-1.5 font-normal">Type</th>
                      <th className="pb-1.5 font-normal">Entry</th>
                      <th className="pb-1.5 font-normal">Exit</th>
                      <th className="pb-1.5 font-normal">Qty</th>
                      <th className="pb-1.5 font-normal">P&L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trades.slice(0, 100).map((trade, i) => (
                      <tr key={i} className="border-t border-[#2A2E39]/50 text-[#D1D4DC]">
                        <td className="py-1.5">{trade.id || i + 1}</td>
                        <td className={trade.direction === 'Long' ? 'text-[#26A69A]' : 'text-[#EF5350]'}>
                          {trade.direction || 'N/A'}
                        </td>
                        <td>${formatNumber(trade.entryPrice || 0)}</td>
                        <td>${formatNumber(trade.exitPrice || 0)}</td>
                        <td>{trade.qty || 0}</td>
                        <td className={(trade.pnl || 0) >= 0 ? 'text-[#26A69A]' : 'text-[#EF5350]'}>
                          ${formatNumber(trade.pnl || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'trading' && (
        <div className="flex-1 flex items-center justify-center text-[#787B86] text-xs">
          Trading Panel — Coming Soon
        </div>
      )}
    </div>
  )
}

interface MetricCardProps {
  label: string
  value: string
  subValue?: string
  isPositive?: boolean
}

function MetricCard({ label, value, subValue, isPositive }: MetricCardProps) {
  const valueColor = isPositive === undefined 
    ? 'text-[#D1D4DC]' 
    : isPositive 
      ? 'text-[#26A69A]' 
      : 'text-[#EF5350]'

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1 text-[#787B86] text-xs">
        {label}
        <Info size={12} className="opacity-50" />
      </div>
      <div className={`text-base font-medium ${valueColor}`}>
        {value}
        {subValue && <span className="text-xs ml-1 opacity-80">{subValue}</span>}
      </div>
    </div>
  )
}
