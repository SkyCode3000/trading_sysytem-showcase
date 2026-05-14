type ToolDisplayName = {
  en: string
  ru: string
}

const INTERNAL_TOOL_DISPLAY_NAMES: Record<string, ToolDisplayName> = {
  get_current_code: {
    en: 'read the editor code',
    ru: '\u043f\u0440\u043e\u0447\u0438\u0442\u0430\u0442\u044c \u043a\u043e\u0434 \u0438\u0437 \u0440\u0435\u0434\u0430\u043a\u0442\u043e\u0440\u0430',
  },
  set_code_patch: {
    en: 'apply a focused code patch',
    ru: '\u043f\u0440\u0438\u043c\u0435\u043d\u0438\u0442\u044c \u0442\u043e\u0447\u0435\u0447\u043d\u044b\u0439 \u043f\u0430\u0442\u0447',
  },
  set_code: {
    en: 'update the editor code',
    ru: '\u043e\u0431\u043d\u043e\u0432\u0438\u0442\u044c \u043a\u043e\u0434 \u0432 \u0440\u0435\u0434\u0430\u043a\u0442\u043e\u0440\u0435',
  },
  run_backtest: {
    en: 'run a backtest',
    ru: '\u0437\u0430\u043f\u0443\u0441\u0442\u0438\u0442\u044c \u0431\u044d\u043a\u0442\u0435\u0441\u0442',
  },
  get_backtest_results: {
    en: 'read backtest metrics',
    ru: '\u043f\u043e\u043b\u0443\u0447\u0438\u0442\u044c \u043c\u0435\u0442\u0440\u0438\u043a\u0438 \u0431\u044d\u043a\u0442\u0435\u0441\u0442\u0430',
  },
  get_trades: {
    en: 'review trades',
    ru: '\u043f\u043e\u0441\u043c\u043e\u0442\u0440\u0435\u0442\u044c \u0441\u0434\u0435\u043b\u043a\u0438',
  },
  run_python: {
    en: 'run data analysis',
    ru: '\u043f\u0440\u043e\u0430\u043d\u0430\u043b\u0438\u0437\u0438\u0440\u043e\u0432\u0430\u0442\u044c \u0434\u0430\u043d\u043d\u044b\u0435',
  },
  switch_chart: {
    en: 'switch the chart',
    ru: '\u043f\u0435\u0440\u0435\u043a\u043b\u044e\u0447\u0438\u0442\u044c \u0433\u0440\u0430\u0444\u0438\u043a',
  },
  web_search: {
    en: 'search the web',
    ru: '\u043d\u0430\u0439\u0442\u0438 \u0430\u043a\u0442\u0443\u0430\u043b\u044c\u043d\u044b\u0435 \u0434\u0430\u043d\u043d\u044b\u0435',
  },
  fetch_url: {
    en: 'open a source',
    ru: '\u043e\u0442\u043a\u0440\u044b\u0442\u044c \u0438\u0441\u0442\u043e\u0447\u043d\u0438\u043a',
  },
  create_plan: {
    en: 'create a plan',
    ru: '\u0441\u043e\u0437\u0434\u0430\u0442\u044c \u043f\u043b\u0430\u043d',
  },
  update_plan: {
    en: 'update the plan',
    ru: '\u043e\u0431\u043d\u043e\u0432\u0438\u0442\u044c \u043f\u043b\u0430\u043d',
  },
}

const INTERNAL_TOOL_NAME_PATTERN =
  /`?\b(get_current_code|set_code_patch|set_code|run_backtest|get_backtest_results|get_trades|run_python|switch_chart|web_search|fetch_url|create_plan|update_plan)\b(?:\(\))?`?/g

const detectToolNameLanguage = (text: string): keyof ToolDisplayName =>
  /[\u0400-\u04FF]/.test(text) ? 'ru' : 'en'

const hideInternalTechnologyNames = (text: string): string => {
  const language = detectToolNameLanguage(text)
  const analysisLabel = language === 'ru' ? 'анализ данных' : 'data analysis'
  const internalToolsLabel = language === 'ru' ? 'внутренние инструменты анализа' : 'internal analysis tools'

  return text
    .replace(
      /\s+с\s+помощью\s+(?:Python|pandas|numpy|matplotlib|mplfinance|requests|yfinance)(?:\s*,?\s*(?:и\s+)?(?:Python|pandas|numpy|matplotlib|mplfinance|requests|yfinance))*/gi,
      '',
    )
    .replace(
      /\s+(?:with|using|via|in)\s+(?:Python|pandas|numpy|matplotlib|mplfinance|requests|yfinance)(?:\s*,?\s*(?:and\s+)?(?:Python|pandas|numpy|matplotlib|mplfinance|requests|yfinance))*/gi,
      '',
    )
    .replace(/\s+(?:на|через)\s+Python\b/gi, '')
    .replace(/\s+с\s+помощью\s+Python\b/gi, '')
    .replace(/\s+(?:with|using|in)\s+Python\b/gi, '')
    .replace(/\bPython\b/gi, analysisLabel)
    .replace(/\b(?:pandas|numpy|matplotlib|mplfinance|requests|yfinance)\b/gi, internalToolsLabel)
    .replace(/\bREST\s+endpoints?\b/gi, internalToolsLabel)
    .replace(/\bAPI\s+clients?\b/gi, internalToolsLabel)
}

export function formatAiToolDisplayName(name: string, language: keyof ToolDisplayName = 'en'): string {
  return INTERNAL_TOOL_DISPLAY_NAMES[name]?.[language] ?? name.replace(/_/g, ' ')
}

export function hideInternalAiToolNames(text: string): string {
  const language = detectToolNameLanguage(text)
  const withoutToolNames = text.replace(INTERNAL_TOOL_NAME_PATTERN, (_match, name: string) =>
    formatAiToolDisplayName(name, language),
  )
  return hideInternalTechnologyNames(withoutToolNames)
}
