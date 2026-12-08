const fixture = (symbol, equity, metrics, trades) => ({ symbol, equity, metrics, trades })

// These fixed values are illustrative fixtures, not historical market data.
export const DEMO_MARKETS = {
  BTCUSDT: fixture('BTC / USDT', [
    100, 101, 99, 102, 103, 101, 104, 103, 105, 104, 106, 103, 105, 107,
    106, 108, 105, 107, 109, 106, 108, 110, 107, 109, 111, 108, 110, 112,
    109, 111, 113, 110, 112, 114, 111, 113, 115, 112, 114, 116, 113, 115,
  ], { netReturn: '+6.2%', drawdown: '−2.8%', winRate: '61.5%', closedTrades: '26' }, [
    { side: 'LONG', entry: '100.0', exit: '102.4', pnl: '+2.4%' },
    { side: 'SHORT', entry: '106.2', exit: '104.9', pnl: '+1.2%' },
    { side: 'LONG', entry: '108.1', exit: '105.8', pnl: '−2.1%' },
    { side: 'LONG', entry: '111.0', exit: '114.1', pnl: '+2.8%' },
  ]),
  ETHUSDT: fixture('ETH / USDT', [
    100, 98, 101, 100, 102, 99, 101, 103, 100, 102, 104, 101, 103, 105,
    102, 104, 106, 103, 105, 107, 104, 106, 108, 105, 107, 109, 106, 108,
    110, 107, 109, 111, 108, 110, 112, 109, 111, 113, 110, 112, 114, 111,
  ], { netReturn: '+4.8%', drawdown: '−3.4%', winRate: '58.0%', closedTrades: '21' }, [
    { side: 'LONG', entry: '100.0', exit: '101.8', pnl: '+1.8%' },
    { side: 'SHORT', entry: '105.4', exit: '107.1', pnl: '−1.6%' },
    { side: 'LONG', entry: '108.0', exit: '111.2', pnl: '+2.9%' },
    { side: 'SHORT', entry: '112.5', exit: '110.7', pnl: '+1.6%' },
  ]),
  SOLUSDT: fixture('SOL / USDT', [
    100, 103, 101, 104, 102, 105, 103, 106, 104, 107, 105, 108, 106, 109,
    107, 110, 108, 111, 109, 112, 110, 113, 111, 114, 112, 115, 113, 116,
    114, 117, 115, 118, 116, 119, 117, 120, 118, 121, 119, 122, 120, 123,
  ], { netReturn: '+8.1%', drawdown: '−4.6%', winRate: '64.2%', closedTrades: '33' }, [
    { side: 'LONG', entry: '100.0', exit: '103.2', pnl: '+3.2%' },
    { side: 'SHORT', entry: '109.0', exit: '111.5', pnl: '−2.3%' },
    { side: 'LONG', entry: '112.1', exit: '116.0', pnl: '+3.5%' },
    { side: 'LONG', entry: '118.4', exit: '120.7', pnl: '+1.9%' },
  ]),
}

export const DEMO_TIMEFRAMES = ['1D', '4H', '1H']