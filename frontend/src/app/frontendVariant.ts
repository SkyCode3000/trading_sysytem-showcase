const defaultAuthOnlyFrontendPorts = '507'

export const parseAuthOnlyFrontendPorts = (value?: string) =>
  (value ?? defaultAuthOnlyFrontendPorts)
    .split(',')
    .map((port) => port.trim())
    .filter(Boolean)

export const isAuthOnlyFrontendPort = (
  port = window.location.port,
  configuredPorts = import.meta.env.VITE_AUTH_ONLY_FRONTEND_PORTS,
) => {
  if (!port) return false
  return parseAuthOnlyFrontendPorts(configuredPorts).includes(port)
}
