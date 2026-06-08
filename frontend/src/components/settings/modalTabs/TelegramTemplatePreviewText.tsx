import type { ReactNode } from 'react'

type PreviewPattern = {
  regex: RegExp
  render: (match: RegExpExecArray, children: ReactNode[], key: string) => ReactNode
}

export function renderTelegramPreviewText(text: string, parseMode: string) {
  if (parseMode === 'html') return renderPreviewPatterns(text, htmlPreviewPatterns(), 'html')
  if (parseMode === 'markdown') return renderPreviewPatterns(text, markdownPreviewPatterns(), 'markdown')
  return text
}

function renderPreviewPatterns(text: string, patterns: PreviewPattern[], keyPrefix: string): ReactNode[] {
  if (!patterns.length || !text) return text ? [text] : []

  const [pattern, ...rest] = patterns
  const nodes: ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  pattern.regex.lastIndex = 0

  while ((match = pattern.regex.exec(text))) {
    if (match.index > lastIndex) {
      nodes.push(...renderPreviewPatterns(text.slice(lastIndex, match.index), rest, `${keyPrefix}-${lastIndex}`))
    }
    const children = renderPreviewPatterns(match[1] ?? '', rest, `${keyPrefix}-${match.index}-child`)
    nodes.push(pattern.render(match, children, `${keyPrefix}-${match.index}`))
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < text.length) {
    nodes.push(...renderPreviewPatterns(text.slice(lastIndex), rest, `${keyPrefix}-${lastIndex}`))
  }

  return nodes
}

function markdownPreviewPatterns(): PreviewPattern[] {
  return [
    {
      regex: /```(?:\w+)?\n?([\s\S]*?)```/g,
      render: (match, _children, key) => (
        <code
          key={key}
          className="my-1 block rounded-md border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-2 py-1 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /`([^`\n]+)`/g,
      render: (match, _children, key) => (
        <code
          key={key}
          className="rounded border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-1 py-0.5 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g,
      render: (match, children, key) => (
        <span key={key} className="font-semibold text-[#8fd3ff] underline decoration-[#8fd3ff]/50">
          {children.length ? children : match[1]}
        </span>
      ),
    },
    {
      regex: /\|\|([\s\S]+?)\|\|/g,
      render: (_match, children, key) => (
        <span key={key} className="rounded bg-white/18 px-1 text-white/75">
          {children}
        </span>
      ),
    },
    { regex: /__([\s\S]+?)__/g, render: (_match, children, key) => <u key={key}>{children}</u> },
    { regex: /\*([^*\n]+)\*/g, render: (_match, children, key) => <strong key={key}>{children}</strong> },
    { regex: /~([^~\n]+)~/g, render: (_match, children, key) => <s key={key}>{children}</s> },
    { regex: /_([^_\n]+)_/g, render: (_match, children, key) => <em key={key}>{children}</em> },
  ]
}

function htmlPreviewPatterns(): PreviewPattern[] {
  return [
    {
      regex: /<pre(?:\s[^>]*)?>([\s\S]*?)<\/pre>/gi,
      render: (match, _children, key) => (
        <code
          key={key}
          className="my-1 block rounded-md border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-2 py-1 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /<code(?:\s[^>]*)?>([\s\S]*?)<\/code>/gi,
      render: (match, _children, key) => (
        <code
          key={key}
          className="rounded border border-border/45 bg-[hsl(var(--surface-soft)/0.86)] px-1 py-0.5 font-mono text-[12px] text-foreground"
        >
          {match[1]}
        </code>
      ),
    },
    {
      regex: /<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      render: (match, _children, key) => (
        <span key={key} className="font-semibold text-[#8fd3ff] underline decoration-[#8fd3ff]/50">
          {match[2]}
        </span>
      ),
    },
    {
      regex: /<span\s+[^>]*class=["'][^"']*\btg-spoiler\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi,
      render: (_match, children, key) => (
        <span key={key} className="rounded bg-white/18 px-1 text-white/75">
          {children}
        </span>
      ),
    },
    {
      regex: /<(?:b|strong)(?:\s[^>]*)?>([\s\S]*?)<\/(?:b|strong)>/gi,
      render: (_match, children, key) => <strong key={key}>{children}</strong>,
    },
    {
      regex: /<(?:i|em)(?:\s[^>]*)?>([\s\S]*?)<\/(?:i|em)>/gi,
      render: (_match, children, key) => <em key={key}>{children}</em>,
    },
    { regex: /<u(?:\s[^>]*)?>([\s\S]*?)<\/u>/gi, render: (_match, children, key) => <u key={key}>{children}</u> },
    {
      regex: /<(?:s|strike|del)(?:\s[^>]*)?>([\s\S]*?)<\/(?:s|strike|del)>/gi,
      render: (_match, children, key) => <s key={key}>{children}</s>,
    },
  ]
}
