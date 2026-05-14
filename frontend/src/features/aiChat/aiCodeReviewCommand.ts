export type AiCodeReviewChatCommand = 'accept' | 'rollback'

const ROLLBACK_PATTERN =
  /\b(rollback|restore|revert|previous|original)\b|(?:\u043e\u0442\u043a\u0430\u0442|\u043e\u0442\u043a\u0430\u0442\u0438|\u0432\u0435\u0440\u043d|\u0438\u0441\u0445\u043e\u0434\u043d|\u043f\u0440\u0435\u0436\u043d)/i

const ACCEPT_PATTERN =
  /\b(accept|keep|confirm|approve)\b|(?:\u043f\u0440\u0438\u043d\u044f\u0442|\u043e\u0441\u0442\u0430\u0432|\u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0434)/i

const FIRST_OPTION_PATTERN =
  /^(?:1[.)]?|first|option\s*1|variant\s*1|\u043f\u0435\u0440\u0432\u044b\u0439|\u0432\u0430\u0440\u0438\u0430\u043d\u0442\s*1)$/i

const NUMBERED_OPTION_PATTERN = /^\s*(\d{1,2})[.)]?\s+(.+)$/gm
const ROLLBACK_OPTION_PATTERN =
  /(?:rollback|restore|revert|\u043e\u0442\u043a\u0430\u0442|\u0432\u0435\u0440\u043d|\u0438\u0441\u0445\u043e\u0434\u043d)/i

const normalizeOptionNumber = (text: string) => {
  const normalized = text.trim().toLowerCase()
  if (/^(?:first|\u043f\u0435\u0440\u0432\u044b\u0439)$/.test(normalized)) return '1'
  if (/^(?:second|\u0432\u0442\u043e\u0440\u043e\u0439)$/.test(normalized)) return '2'
  const match = /^(?:option\s*|variant\s*|\u0432\u0430\u0440\u0438\u0430\u043d\u0442\s*)?(\d{1,2})[.)]?$/.exec(normalized)
  return match?.[1] ?? null
}

const findRollbackOptionNumber = (text: string) => {
  NUMBERED_OPTION_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = NUMBERED_OPTION_PATTERN.exec(text)) !== null) {
    if (ROLLBACK_OPTION_PATTERN.test(match[2])) return match[1]
  }
  return null
}

export const parseAiCodeReviewChatCommand = (
  text: string,
  recentAssistantText = '',
): AiCodeReviewChatCommand | null => {
  const normalized = text.trim()
  if (!normalized) return null
  if (ROLLBACK_PATTERN.test(normalized)) return 'rollback'
  if (ACCEPT_PATTERN.test(normalized)) return 'accept'
  const optionNumber = normalizeOptionNumber(normalized)
  if (
    (FIRST_OPTION_PATTERN.test(normalized) || optionNumber) &&
    optionNumber &&
    optionNumber === findRollbackOptionNumber(recentAssistantText)
  ) {
    return 'rollback'
  }
  return null
}
