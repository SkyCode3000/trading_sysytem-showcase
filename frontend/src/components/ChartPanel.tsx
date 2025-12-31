import ReactECharts from 'echarts-for-react'
import { useAppStore } from '../store/appStore'
import { useMemo } from 'react'

export default function ChartPanel() {
  const { bars, result } = useAppStore()

  const option = useMemo(() => {
    if (bars.length === 0) {
      return {
        backgroundColor: 'transparent',
        title: {
          text: 'No data - Run backtest to load chart',
          left: 'center',
          top: 'center',
          textStyle: { color: '#888' },
        },
      }
    }

    const candlestickData = bars.map(bar => [bar.open, bar.close, bar.low, bar.high])
    const volumeData = bars.map(bar => bar.volume)
    const times = bars.map(bar => new Date(bar.time).toLocaleString())

    // Get plot series from results
    const plotSeries = result?.plots
      ? Object.entries(result.plots).map(([name, data]) => ({
          name,
          type: 'line',
          data: data,
          smooth: true,
          lineStyle: { width: 1 },
          showSymbol: false,
          xAxisIndex: 0,
          yAxisIndex: 0,
        }))
      : []

    // Trade markers (with safe access)
    const buyMarkers = (result?.trades || [])
      .filter(t => t.direction === 'Long' && t.entryBar >= 0 && t.entryBar < bars.length)
      .map(t => ({
        name: 'Buy',
        coord: [t.entryBar, (bars[t.entryBar]?.low || t.entryPrice) * 0.998],
        value: t.entryPrice?.toFixed(2) || '0',
        itemStyle: { color: '#22c55e' },
        symbol: 'triangle',
        symbolSize: 10,
      }))

    const sellMarkers = (result?.trades || [])
      .filter(t => t.direction === 'Long' && t.exitBar > 0 && t.exitBar < bars.length)
      .map(t => ({
        name: 'Sell',
        coord: [t.exitBar, (bars[t.exitBar]?.high || t.exitPrice) * 1.002],
        value: t.exitPrice?.toFixed(2) || '0',
        itemStyle: { color: '#ef4444' },
        symbol: 'triangle',
        symbolSize: 10,
        symbolRotate: 180,
      }))

    return {
      backgroundColor: 'transparent',
      animation: false,
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'cross' },
      },
      legend: {
        data: ['Candlestick', ...Object.keys(result?.plots || {})],
        top: 10,
        textStyle: { color: '#888' },
      },
      grid: [
        { left: 60, right: 20, top: 60, height: '50%' },
        { left: 60, right: 20, top: '72%', height: '18%' },
      ],
      xAxis: [
        {
          type: 'category',
          data: times,
          scale: true,
          boundaryGap: false,
          axisLine: { onZero: false },
          splitLine: { show: false },
          min: 'dataMin',
          max: 'dataMax',
        },
        {
          type: 'category',
          gridIndex: 1,
          data: times,
          scale: true,
          boundaryGap: false,
          axisLine: { onZero: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          min: 'dataMin',
          max: 'dataMax',
        },
      ],
      yAxis: [
        {
          scale: true,
          splitArea: { show: true },
        },
        {
          scale: true,
          gridIndex: 1,
          splitNumber: 2,
          axisLabel: { show: false },
          axisLine: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
        },
      ],
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: [0, 1],
          start: 80,
          end: 100,
        },
        {
          show: true,
          xAxisIndex: [0, 1],
          type: 'slider',
          top: '93%',
          start: 80,
          end: 100,
        },
      ],
      series: [
        {
          name: 'Candlestick',
          type: 'candlestick',
          data: candlestickData,
          itemStyle: {
            color: '#22c55e',
            color0: '#ef4444',
            borderColor: '#22c55e',
            borderColor0: '#ef4444',
          },
          markPoint: {
            data: [...buyMarkers, ...sellMarkers],
          },
        },
        {
          name: 'Volume',
          type: 'bar',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: volumeData,
          itemStyle: {
            color: (params: { dataIndex: number }) => {
              const bar = bars[params.dataIndex]
              return bar.close >= bar.open ? '#22c55e33' : '#ef444433'
            },
          },
        },
        ...plotSeries,
      ],
    }
  }, [bars, result])

  return (
    <div className="flex-1 p-2">
      <ReactECharts
        option={option}
        style={{ height: '100%', width: '100%' }}
        opts={{ renderer: 'canvas' }}
      />
    </div>
  )
}
