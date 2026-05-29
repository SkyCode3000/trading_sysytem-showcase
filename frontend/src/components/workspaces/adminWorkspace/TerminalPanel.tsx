import { FitAddon } from '@xterm/addon-fit'
import { Terminal as XTerm } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { Maximize2, Plug, Power, Terminal as TerminalIcon, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  buildAdminTerminalUrl,
  sendTerminalInput,
  sendTerminalResize,
  type AdminTerminalSize,
} from '../../../lib/adminTerminalSocket'
import Button from '../../ui/Button'
import { SectionTitle, StatusBanner } from './AdminPrimitives'

type ConnectionState = 'disconnected' | 'connecting' | 'connected'

type TerminalServerMessage =
  | {
      type: 'ready'
      shell: string
      platform: string
      cwd: string
      cols: number
      rows: number
    }
  | { type: 'closed'; message: string }
  | { type: 'error'; message: string }
  | { type: 'pong' }

export default function TerminalPanel() {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const terminalRef = useRef<XTerm | null>(null)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const socketRef = useRef<WebSocket | null>(null)
  const resizeObserverRef = useRef<ResizeObserver | null>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>('disconnected')
  const [error, setError] = useState<string | null>(null)
  const [sessionInfo, setSessionInfo] = useState<string>('No session')

  const currentSize = useCallback((): AdminTerminalSize => {
    const terminal = terminalRef.current
    return {
      cols: terminal?.cols ?? 120,
      rows: terminal?.rows ?? 34,
    }
  }, [])

  const fitTerminal = useCallback(() => {
    const fitAddon = fitAddonRef.current
    const terminal = terminalRef.current
    if (!fitAddon || !terminal) return
    try {
      fitAddon.fit()
      sendTerminalResize(socketRef.current, currentSize())
    } catch {
      // xterm can throw while its host is detached during tab switches.
    }
  }, [currentSize])

  const disconnect = useCallback(() => {
    const socket = socketRef.current
    socketRef.current = null
    if (socket && socket.readyState !== WebSocket.CLOSED) {
      socket.close(1000, 'client_disconnect')
    }
    setConnectionState('disconnected')
  }, [])

  const handleServerText = useCallback(
    (payload: string) => {
      let message: TerminalServerMessage | null = null
      try {
        message = JSON.parse(payload)
      } catch {
        terminalRef.current?.write(payload)
        return
      }
      if (!message || typeof message.type !== 'string') return
      if (message.type === 'ready') {
        setConnectionState('connected')
        setSessionInfo(`${message.platform} · ${message.shell} · ${message.cwd}`)
        fitTerminal()
        return
      }
      if (message.type === 'closed') {
        setConnectionState('disconnected')
        setSessionInfo('No session')
        terminalRef.current?.writeln(`\r\n\x1b[90m${message.message}\x1b[0m`)
        return
      }
      if (message.type === 'error') {
        setError(message.message)
        terminalRef.current?.writeln(`\r\n\x1b[31m${message.message}\x1b[0m`)
      }
    },
    [fitTerminal],
  )

  const connect = useCallback(async () => {
    if (connectionState === 'connecting' || connectionState === 'connected') return
    setError(null)
    setConnectionState('connecting')
    terminalRef.current?.focus()
    try {
      const url = await buildAdminTerminalUrl(currentSize())
      const socket = new WebSocket(url)
      socket.binaryType = 'arraybuffer'
      socketRef.current = socket

      socket.onopen = () => {
        sendTerminalResize(socket, currentSize())
      }
      socket.onmessage = (event) => {
        if (typeof event.data === 'string') {
          handleServerText(event.data)
          return
        }
        if (event.data instanceof ArrayBuffer) {
          terminalRef.current?.write(new Uint8Array(event.data))
          return
        }
        if (event.data instanceof Blob) {
          void event.data.arrayBuffer().then((buffer) => {
            terminalRef.current?.write(new Uint8Array(buffer))
          })
        }
      }
      socket.onerror = () => {
        setError('Terminal socket error')
      }
      socket.onclose = () => {
        if (socketRef.current === socket) {
          socketRef.current = null
          setConnectionState('disconnected')
          setSessionInfo('No session')
        }
      }
    } catch (err) {
      setConnectionState('disconnected')
      setError(err instanceof Error ? err.message : 'Failed to open terminal')
    }
  }, [connectionState, currentSize, handleServerText])

  useEffect(() => {
    if (!hostRef.current || terminalRef.current) return
    const terminal = new XTerm({
      allowTransparency: false,
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: 'Cascadia Mono, JetBrains Mono, Consolas, Menlo, monospace',
      fontSize: 13,
      fontWeight: '400',
      lineHeight: 1.12,
      macOptionIsMeta: true,
      scrollback: 8000,
      tabStopWidth: 8,
      theme: {
        background: '#070b11',
        foreground: '#d8dee9',
        cursor: '#f8fafc',
        selectionBackground: '#334155',
        black: '#0f172a',
        red: '#ef4444',
        green: '#22c55e',
        yellow: '#eab308',
        blue: '#60a5fa',
        magenta: '#c084fc',
        cyan: '#22d3ee',
        white: '#e5e7eb',
        brightBlack: '#475569',
        brightRed: '#f87171',
        brightGreen: '#4ade80',
        brightYellow: '#facc15',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#67e8f9',
        brightWhite: '#ffffff',
      },
    })
    const fitAddon = new FitAddon()
    terminal.loadAddon(fitAddon)
    terminal.open(hostRef.current)
    terminalRef.current = terminal
    fitAddonRef.current = fitAddon
    terminal.onData((data) => {
      sendTerminalInput(socketRef.current, data)
    })
    terminal.onResize((size) => {
      sendTerminalResize(socketRef.current, size)
    })

    resizeObserverRef.current = new ResizeObserver(() => fitTerminal())
    resizeObserverRef.current.observe(hostRef.current)
    window.setTimeout(() => fitTerminal(), 0)

    return () => {
      resizeObserverRef.current?.disconnect()
      resizeObserverRef.current = null
      disconnect()
      terminal.dispose()
      terminalRef.current = null
      fitAddonRef.current = null
    }
  }, [disconnect, fitTerminal])

  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)]">
      {error ? <StatusBanner tone="danger" message={error} onClose={() => setError(null)} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/60 p-3">
        <div className="min-w-0">
          <SectionTitle icon={TerminalIcon} label="Terminal" />
          <div className="mt-1 truncate text-xs text-muted-foreground">{sessionInfo}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              connectionState === 'connected'
                ? 'rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-300'
                : connectionState === 'connecting'
                  ? 'rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-300'
                  : 'rounded-full border border-border/70 px-2 py-1 text-xs font-medium text-muted-foreground'
            }
          >
            {connectionState}
          </span>
          <Button variant="secondary" size="sm" onClick={() => terminalRef.current?.clear()}>
            <Trash2 size={14} />
            Clear
          </Button>
          <Button variant="secondary" size="sm" onClick={fitTerminal}>
            <Maximize2 size={14} />
            Fit
          </Button>
          {connectionState === 'connected' || connectionState === 'connecting' ? (
            <Button variant="danger" size="sm" onClick={disconnect}>
              <Power size={14} />
              Disconnect
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={() => void connect()}>
              <Plug size={14} />
              Connect
            </Button>
          )}
        </div>
      </div>
      <div className="p-3">
        <div
          ref={hostRef}
          className="h-[68vh] min-h-[520px] overflow-hidden rounded-lg border border-border/70 bg-[#070b11] p-2 shadow-inner"
        />
      </div>
    </section>
  )
}
