import { Editor, loader } from '@monaco-editor/react'
import { ArrowUpToLine, Check, Copy } from 'lucide-react'
import { useState } from 'react'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'

loader.config({ paths: { vs: '/monaco/vs' } })

export function MonacoCodeBlock({ code, lang }: { code: string; lang: string }) {
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), (a, b) => a.themeId === b.themeId)
  const monacoTheme = themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'
  const language = lang === 'pine' || lang === '' || lang === 'pinescript' ? 'pine' : lang || 'plaintext'
  const isPine = language === 'pine'
  const languageLabel = isPine ? 'pine script' : language
  const lineCount = code.split('\n').length
  const height = Math.min(Math.max(lineCount * 19 + 24, 60), 520)
  const [copied, setCopied] = useState(false)
  const [sent, setSent] = useState(false)
  const setCode = useAppStore((state) => state.setCode)

  const handleCopy = () => {
    navigator.clipboard.writeText(code).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }).catch(() => {})
  }

  const handleSendToEditor = () => {
    setCode(code)
    setSent(true)
    setTimeout(() => setSent(false), 1500)
  }

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-border/50">
      <div className="flex items-center justify-between border-b border-border/40 bg-[hsl(var(--surface-soft)/0.6)] px-3 py-1">
        <span className="font-mono text-[10px] text-muted-foreground/60">{languageLabel}</span>
        <div className="flex items-center gap-1">
          <button
            onClick={handleCopy}
            title="Copy code"
            className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-border/40 hover:text-foreground transition-colors"
          >
            {copied ? <Check size={11} className="text-green-400" /> : <Copy size={11} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          {isPine && (
            <button
              onClick={handleSendToEditor}
              title="Send to editor"
              className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-primary/20 hover:text-primary transition-colors"
            >
              {sent ? <Check size={11} className="text-green-400" /> : <ArrowUpToLine size={11} />}
              {sent ? 'Sent' : 'To editor'}
            </button>
          )}
        </div>
      </div>
      <div style={{ height }}>
        <Editor
          height={height}
          width="100%"
          language={language}
          theme={monacoTheme}
          value={code}
          options={{
            readOnly: true,
            minimap: { enabled: false },
            fontSize: 12,
            fontFamily: 'Cascadia Code, Consolas, monospace',
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            automaticLayout: true,
            wordWrap: 'off',
            folding: false,
            lineDecorationsWidth: 0,
            overviewRulerLanes: 0,
            hideCursorInOverviewRuler: true,
            scrollbar: { vertical: 'auto', horizontal: 'auto', verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
            padding: { top: 8, bottom: 8 },
            contextmenu: false,
            domReadOnly: true,
            renderLineHighlight: 'none',
            guides: { indentation: true },
          }}
        />
      </div>
    </div>
  )
}
