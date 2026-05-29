import { API_BASE_URL, refreshAccessToken } from './apiClient'

export type AdminTerminalSize = {
  cols: number
  rows: number
}

export const buildAdminTerminalUrl = async ({ cols, rows }: AdminTerminalSize): Promise<string> => {
  const token = await refreshAccessToken()
  if (!token) {
    throw new Error('Authentication required')
  }
  const base = new URL(API_BASE_URL)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  const url = new URL('/v1/admin/terminal/ws', base)
  url.searchParams.set('token', token)
  url.searchParams.set('cols', String(Math.max(1, Math.floor(cols))))
  url.searchParams.set('rows', String(Math.max(1, Math.floor(rows))))
  return url.toString()
}

export const sendTerminalInput = (socket: WebSocket | null, data: string) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false
  socket.send(JSON.stringify({ type: 'input', data }))
  return true
}

export const sendTerminalResize = (socket: WebSocket | null, size: AdminTerminalSize) => {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false
  socket.send(
    JSON.stringify({
      type: 'resize',
      cols: Math.max(1, Math.floor(size.cols)),
      rows: Math.max(1, Math.floor(size.rows)),
    }),
  )
  return true
}
