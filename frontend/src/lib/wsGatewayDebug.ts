const DEBUG_STORAGE_KEY = 'pine:wsGatewayDebug'

export const isWsGatewayDebugEnabled = () => {
  if (!import.meta.env.DEV) return false
  try {
    return window.localStorage.getItem(DEBUG_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export const logWsGatewayDebug = (...args: unknown[]) => {
  if (!isWsGatewayDebugEnabled()) return
  console.debug(...args)
}
