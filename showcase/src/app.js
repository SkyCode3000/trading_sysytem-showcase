import { DEMO_MARKETS, DEMO_TIMEFRAMES } from './demo-data.js'

const symbolSelect = document.querySelector('#symbol-select')
const replayButton = document.querySelector('#run-replay')
const replayLabel = document.querySelector('#run-label')
const replayStatus = document.querySelector('#replay-status')
const progressTrack = document.querySelector('.progress-track')
const progressFill = document.querySelector('#progress-fill')
const chartCaption = document.querySelector('#chart-caption')
const chart = document.querySelector('#equity-chart')
let timeframe = DEMO_TIMEFRAMES[0]
let replayFrame = 0

const setText = (selector, value) => {
  const element = document.querySelector(selector)
  if (element) element.textContent = value
}

const createSvgElement = (name, attributes = {}) => {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value))
  return element
}

const visiblePointCount = (count) => {
  if (timeframe === '4H') return Math.max(12, Math.round(count * 0.68))
  if (timeframe === '1H') return Math.max(12, Math.round(count * 0.38))
  return count
}

const renderChart = (market) => {
  const points = market.equity.slice(-visiblePointCount(market.equity.length))
  const width = 1000
  const height = 300
  const padding = 8
  const min = Math.min(...points) - 1
  const max = Math.max(...points) + 1
  const span = Math.max(1, max - min)
  const coordinates = points.map((value, index) => {
    const x = padding + (index / Math.max(1, points.length - 1)) * (width - padding * 2)
    const y = height - padding - ((value - min) / span) * (height - padding * 2)
    return [x, y]
  })
  const line = coordinates.map(([x, y], index) => `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${line} L ${coordinates.at(-1)[0].toFixed(1)} ${height} L ${coordinates[0][0].toFixed(1)} ${height} Z`
  const [lastX, lastY] = coordinates.at(-1)

  chart.replaceChildren()
  const defs = createSvgElement('defs')
  const gradient = createSvgElement('linearGradient', { id: 'area-gradient', x1: '0', x2: '0', y1: '0', y2: '1' })
  gradient.append(
    createSvgElement('stop', { offset: '0%', 'stop-color': '#a9e96e', 'stop-opacity': '.22' }),
    createSvgElement('stop', { offset: '100%', 'stop-color': '#a9e96e', 'stop-opacity': '0' }),
  )
  defs.append(gradient)
  chart.append(defs)

  for (let index = 1; index <= 4; index += 1) {
    const y = (height / 5) * index
    chart.append(createSvgElement('line', { x1: 0, x2: width, y1: y, y2: y, class: 'chart-grid-line' }))
  }
  chart.append(createSvgElement('path', { d: area, class: 'chart-area' }))
  chart.append(createSvgElement('path', { d: line, class: 'chart-line' }))
  chart.append(createSvgElement('circle', { cx: lastX, cy: lastY, r: 5, class: 'chart-last-dot' }))
  chart.setAttribute('aria-label', `Synthetic equity curve for ${market.symbol}, ${points.length} fixture points`)
  chartCaption.textContent = `Fixed synthetic sequence · ${points.length} points · ${timeframe} display`
}

const renderTrades = (market) => {
  const tbody = document.querySelector('#trade-rows')
  tbody.replaceChildren()
  for (const trade of market.trades) {
    const row = document.createElement('tr')
    const marketCell = document.createElement('td')
    marketCell.textContent = market.symbol
    const sideCell = document.createElement('td')
    const side = document.createElement('span')
    side.className = `side-pill ${trade.side.toLowerCase()}`
    side.textContent = trade.side
    sideCell.append(side)
    const entryCell = document.createElement('td')
    entryCell.textContent = trade.entry
    const exitCell = document.createElement('td')
    exitCell.textContent = trade.exit
    const pnlCell = document.createElement('td')
    pnlCell.className = trade.pnl.startsWith('+') ? 'pnl-positive' : 'pnl-negative'
    pnlCell.textContent = trade.pnl
    row.append(marketCell, sideCell, entryCell, exitCell, pnlCell)
    tbody.append(row)
  }
  setText('#trade-count', `${market.trades.length} rows`)
}

const renderMarket = () => {
  const market = DEMO_MARKETS[symbolSelect.value] ?? DEMO_MARKETS.BTCUSDT
  setText('#net-return', market.metrics.netReturn)
  setText('#max-drawdown', market.metrics.drawdown)
  setText('#win-rate', market.metrics.winRate)
  setText('#closed-trades', market.metrics.closedTrades)
  renderChart(market)
  renderTrades(market)
}

const runFixtureReplay = () => {
  if (replayFrame) return
  replayButton.disabled = true
  replayLabel.textContent = 'Replaying fixture…'
  replayStatus.textContent = 'Rendering fixed sample states…'
  const startedAt = performance.now()
  const duration = 1800

  const update = (now) => {
    const progress = Math.min(100, Math.round(((now - startedAt) / duration) * 100))
    progressFill.style.width = `${progress}%`
    progressTrack.setAttribute('aria-valuenow', String(progress))
    if (progress < 100) {
      replayFrame = requestAnimationFrame(update)
      return
    }
    replayFrame = 0
    replayButton.disabled = false
    replayLabel.textContent = 'Run demo replay'
    replayStatus.textContent = 'Replay complete · fixture data only · no engine ran'
  }

  replayFrame = requestAnimationFrame(update)
}

symbolSelect.addEventListener('change', renderMarket)
replayButton.addEventListener('click', runFixtureReplay)
for (const button of document.querySelectorAll('[data-timeframe]')) {
  button.addEventListener('click', () => {
    const nextTimeframe = button.dataset.timeframe
    if (!DEMO_TIMEFRAMES.includes(nextTimeframe)) return
    timeframe = nextTimeframe
    document.querySelectorAll('[data-timeframe]').forEach((item) => {
      item.classList.toggle('is-active', item === button)
    })
    renderMarket()
  })
}
for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach((item) => {
      item.classList.toggle('is-active', item === button)
    })
    replayStatus.textContent = `${button.textContent.trim()} preview · offline demo`
  })
}

renderMarket()