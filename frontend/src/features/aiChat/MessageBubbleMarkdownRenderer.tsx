import type { AiMarkdownPart } from './aiMarkdown'
import { MonacoCodeBlock } from './MonacoCodeBlock'

type MessageBubbleMarkdownRendererProps = {
  baseParts: AiMarkdownPart[] | null
  streamingChunkIndex?: number
  streamingParts: AiMarkdownPart[] | null
}

export default function MessageBubbleMarkdownRenderer({
  baseParts,
  streamingChunkIndex,
  streamingParts,
}: MessageBubbleMarkdownRendererProps) {
  return (
    <>
      {baseParts?.map((part, index) => (
        part.kind === 'code' ? (
          <MonacoCodeBlock key={`base-${index}`} code={part.code} lang={part.lang} />
        ) : (
          <div
            key={`base-${index}`}
            dangerouslySetInnerHTML={{ __html: part.html }}
          />
        )
      ))}
      {streamingParts?.map((part, index) => {
        const isLast = index === (streamingParts.length - 1)
        const key = `stream-${index}-${streamingChunkIndex ?? 0}`
        return part.kind === 'code' ? (
          <div key={key} className={isLast ? 'chunk-fadein' : undefined}>
            <MonacoCodeBlock code={part.code} lang={part.lang} />
          </div>
        ) : (
          <div
            key={key}
            className={isLast ? 'chunk-fadein' : undefined}
            dangerouslySetInnerHTML={{ __html: part.html }}
          />
        )
      })}
    </>
  )
}
