export const highlightMatch = (text: string, normalizedQuery: string) => {
  if (!normalizedQuery) return text
  const lower = text.toLowerCase()
  const index = lower.indexOf(normalizedQuery)
  if (index < 0) return text

  const before = text.slice(0, index)
  const match = text.slice(index, index + normalizedQuery.length)
  const after = text.slice(index + normalizedQuery.length)

  return (
    <>
      {before}
      <span className="text-foreground">{match}</span>
      {after}
    </>
  )
}
