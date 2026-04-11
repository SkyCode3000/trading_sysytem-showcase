export const formatOptimizerResultCount = (value: number) =>
  new Intl.NumberFormat('en-US').format(Math.floor(value))

export const formatOptimizerWinRate = (value: number) =>
  `${(value > 1 ? value : value * 100).toFixed(1)}%`
