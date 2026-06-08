export const hasAny = (text: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text))

export function requiresCurrentStrategySource(text: string): boolean {
  return requiresStrategyAudit(text) || hasAny(text, [
    /\b(how|why|explain|describe|what)\b.*\b(current|this|strategy|script|code)\b/i,
    /\b(current|this)\b.*\b(strategy|script|code)\b.*\b(work|works|logic|entry|exit|signal|indicator|condition|filter)\b/i,
    /\b(entry|exit|signal|indicator|condition|filter|strategy\.entry|strategy\.exit|strategy\.close)\b/i,
    /(РєР°Рє|РїРѕС‡РµРјСѓ|РѕР±СЉСЏСЃРЅРё|РѕРїРёС€Рё|СЂР°СЃСЃРєР°Р¶Рё|С‡С‚Рѕ).*(С‚РµРєСѓС‰|СЌС‚Р°|СЌС‚РѕС‚|СЃС‚СЂР°С‚РµРі|СЃРєСЂРёРїС‚|РєРѕРґ)/i,
    /(С‚РµРєСѓС‰|СЌС‚Р°|СЌС‚РѕС‚).*(СЃС‚СЂР°С‚РµРі|СЃРєСЂРёРїС‚|РєРѕРґ).*(СЂР°Р±РѕС‚|Р»РѕРіРёРє|РІС…РѕРґ|РІС‹С…РѕРґ|СЃРёРіРЅР°Р»|РёРЅРґРёРєР°С‚РѕСЂ|СѓСЃР»РѕРІ|С„РёР»СЊС‚СЂ)/i,
    /(РІС…РѕРґ|РІС‹С…РѕРґ|СЃРёРіРЅР°Р»|РёРЅРґРёРєР°С‚РѕСЂ|СѓСЃР»РѕРІ|С„РёР»СЊС‚СЂ|strategy\.entry|strategy\.exit|strategy\.close)/i,
  ])
}

export function requiresStrategyAudit(text: string): boolean {
  return hasAny(text, [
    /\b(how|why|explain|describe|what)\b.*\b(current|this|strategy|script|code)\b.*\b(work|works|does|do|logic|entry|exit|signal|indicator|condition|filter)\b/i,
    /\b(current|this|strategy|script|code|pine)\b.*\b(problem|problems|issue|issues|bug|bugs|risk|risks|critical|audit|review|repaint|repainting|lookahead|future leak|future data|peek|overfit|overfitting|slippage|commission)\b/i,
    /\b(problem|problems|issue|issues|bug|bugs|risk|risks|critical|audit|review|repaint|repainting|lookahead|future leak|future data|peek|overfit|overfitting|slippage|commission)\b.*\b(current|this|strategy|script|code|pine)\b/i,
    /(?:\u0447\u0442\u043e|\u043a\u0430\u043a|\u043e\u0431\u044a\u044f\u0441\u043d\u0438|\u043e\u043f\u0438\u0448\u0438|\u0440\u0430\u0441\u0441\u043a\u0430\u0436\u0438).*(?:\u0434\u0435\u043b\u0430|\u0440\u0430\u0431\u043e\u0442|\u043b\u043e\u0433\u0438\u043a|\u0432\u0445\u043e\u0434|\u0432\u044b\u0445\u043e\u0434|\u0441\u0438\u0433\u043d\u0430\u043b|\u0443\u0441\u043b\u043e\u0432).*(?:\u0442\u0435\u043a\u0443\u0449|\u044d\u0442\u0430|\u044d\u0442\u043e\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0441\u043a\u0440\u0438\u043f\u0442|\u043a\u043e\u0434)/i,
    /(?:\u0447\u0442\u043e|\u043a\u0430\u043a|\u043e\u0431\u044a\u044f\u0441\u043d\u0438|\u043e\u043f\u0438\u0448\u0438|\u0440\u0430\u0441\u0441\u043a\u0430\u0436\u0438).*(?:\u0442\u0435\u043a\u0443\u0449|\u044d\u0442\u0430|\u044d\u0442\u043e\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0441\u043a\u0440\u0438\u043f\u0442|\u043a\u043e\u0434).*(?:\u0434\u0435\u043b\u0430|\u0440\u0430\u0431\u043e\u0442|\u043b\u043e\u0433\u0438\u043a|\u0432\u0445\u043e\u0434|\u0432\u044b\u0445\u043e\u0434|\u0441\u0438\u0433\u043d\u0430\u043b|\u0443\u0441\u043b\u043e\u0432)/i,
    /(?:\u0435\u0441\u0442\u044c \u043b\u0438|\u043d\u0430\u0439\u0434\u0438|\u043f\u0440\u043e\u0432\u0435\u0440\u044c|\u0432\u044b\u044f\u0432\u0438|\u043a\u0430\u043a\u0438\u0435).*(?:\u043f\u0440\u043e\u0431\u043b\u0435\u043c|\u043e\u0448\u0438\u0431|\u0440\u0438\u0441\u043a|\u043a\u0440\u0438\u0442\u0438\u0447|\u043d\u0435\u0434\u043e\u0441\u0442\u0430\u0442|\u043f\u0435\u0440\u0435\u0440\u0438\u0441|\u0440\u0435\u043f\u0435\u0439\u043d\u0442|\u0437\u0430\u0433\u043b\u044f\u0434|\u0431\u0443\u0434\u0443\u0449|\u0441\u043b\u0438\u043f\u043f\u0435\u0434\u0436|\u043a\u043e\u043c\u0438\u0441\u0441|\u043e\u0432\u0435\u0440\u0444\u0438\u0442|\u043f\u0435\u0440\u0435\u043e\u0431\u0443\u0447)/i,
    /(?:\u043f\u0440\u043e\u0431\u043b\u0435\u043c|\u043e\u0448\u0438\u0431|\u0440\u0438\u0441\u043a|\u043a\u0440\u0438\u0442\u0438\u0447|\u043d\u0435\u0434\u043e\u0441\u0442\u0430\u0442|\u043f\u0435\u0440\u0435\u0440\u0438\u0441|\u0440\u0435\u043f\u0435\u0439\u043d\u0442|\u0437\u0430\u0433\u043b\u044f\u0434|\u0431\u0443\u0434\u0443\u0449|\u0441\u043b\u0438\u043f\u043f\u0435\u0434\u0436|\u043a\u043e\u043c\u0438\u0441\u0441|\u043e\u0432\u0435\u0440\u0444\u0438\u0442|\u043f\u0435\u0440\u0435\u043e\u0431\u0443\u0447).*(?:\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0441\u043a\u0440\u0438\u043f\u0442|\u043a\u043e\u0434)/i,
  ])
}

export function detectPromptLanguage(text: string): 'en' | 'ru' {
  const cyrillic = (text.match(/[\u0400-\u04FF]/g) ?? []).length
  const latin = (text.match(/[a-zA-Z]/g) ?? []).length
  if (cyrillic > latin * 0.3) return 'ru'
  return 'en'
}

export const CRYPTO_PAIR_PATTERN = /\b[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH)\b/i
export const MARKET_FORECAST_PATTERN =
  /\b(forecast|prediction|outlook|setup|technical analysis|ta|trend|support|resistance|target|signal)\b/i
export const RU_MARKET_FORECAST_PATTERN =
  /(?:\u043f\u0440\u043e\u0433\u043d\u043e\u0437|\u043f\u0435\u0440\u0441\u043f\u0435\u043a\u0442\u0438\u0432|\u043e\u0436\u0438\u0434\u0430|\u0441\u0446\u0435\u043d\u0430\u0440|\u0442\u0440\u0435\u043d\u0434|\u043f\u043e\u0434\u0434\u0435\u0440\u0436|\u0441\u043e\u043f\u0440\u043e\u0442\u0438\u0432|\u0446\u0435\u043b|\u0441\u0438\u0433\u043d\u0430\u043b|\u0442\u0435\u0445\u0430\u043d\u0430\u043b\u0438\u0437|\u0430\u043d\u0430\u043b\u0438\u0437)/i
export const MARKET_VOLUME_PATTERN = /\b(volume|liquidity|turnover|traded\s+volume)\b/i
export const RU_MARKET_VOLUME_PATTERN =
  /(?:\u043e\u0431[\u044a\u044c]?[\u0435\u0451]\u043c|\u043b\u0438\u043a\u0432\u0438\u0434\u043d|\u043e\u0431\u043e\u0440\u043e\u0442|\u0442\u043e\u0440\u0433\u043e\u0432)/i
export const CHART_SWITCH_PATTERN =
  /\b(open|show|switch|go to|load|change)\b.*\b(chart|symbol|pair|coin|market|[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH))\b/i
export const RU_CHART_SWITCH_PATTERN =
  /(?:\u043e\u0442\u043a\u0440\u043e\u0439|\u043f\u043e\u043a\u0430\u0436\u0438|\u043f\u0435\u0440\u0435\u0439\u0434|\u043f\u0435\u0440\u0435\u043a\u043b\u044e\u0447|\u0437\u0430\u0433\u0440\u0443\u0437).*(?:\u0433\u0440\u0430\u0444\u0438\u043a|\u043c\u043e\u043d\u0435\u0442|\u043f\u0430\u0440|\u0441\u0438\u043c\u0432\u043e\u043b|[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH))/i

export const POWER_PATTERNS = [
  /\b(power|deep|detailed|full rewrite|from scratch|architecture|refactor|optimize|optimization|long answer)\b/i,
  /(?:\u043c\u0430\u043a\u0441\u0438\u043c\u0430\u043b|\u043f\u043e\u0434\u0440\u043e\u0431|\u0434\u0435\u0442\u0430\u043b|\u0433\u043b\u0443\u0431\u043e\u043a|\u043f\u043e\u043b\u043d\u044b\u0439|\u043f\u043e\u043b\u043d\u043e\u0441\u0442)/i,
  /(РіР»СѓР±РѕРє|РїРѕРґСЂРѕР±|РїРѕР»РЅРѕСЃС‚СЊСЋ|СЃ РЅСѓР»СЏ|Р°СЂС…РёС‚РµРєС‚|СЂРµС„Р°РєС‚РѕСЂ|РѕРїС‚РёРјРёР·|РґР»РёРЅРЅ|Р±РѕР»СЊС€РѕР№ РѕС‚РІРµС‚|РїРѕР»РЅС‹Р№ rewrite)/i,
]

export const BALANCED_PATTERNS = [
  /\b(improve|fix|change|edit|apply|patch|rewrite|optimize)\b.*\b(code|pine|script|strategy|indicator)\b/i,
  /(?:\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0434\u043e\u0431\u0430\u0432|\u0438\u0437\u043c\u0435\u043d|\u043f\u0435\u0440\u0435\u043f\u0438\u0448|\u043e\u043f\u0442\u0438\u043c\u0438\u0437|\u043f\u0430\u0442\u0447).*(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442)/i,
  CRYPTO_PAIR_PATTERN,
  MARKET_FORECAST_PATTERN,
  RU_MARKET_FORECAST_PATTERN,
  MARKET_VOLUME_PATTERN,
  RU_MARKET_VOLUME_PATTERN,
  /\b(draw|chart|candles?|price|market|quote|ohlcv|volatile|volatility|ranking|rank|compare)\b/i,
  /\b(pine|code|script|strategy|indicator|editor|compile|backtest|trade|order|plot|chart|candle|price|market|news|latest|plan|steps)\b/i,
  /\b(table|ranking|rank|compare)\b/i,
  /(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442\u043e\u0440|\u0440\u0435\u0434\u0430\u043a\u0442\u043e\u0440|\u043a\u043e\u043c\u043f\u0438\u043b|\u0431\u044d\u043a\u0442\u0435\u0441\u0442|\u0441\u0434\u0435\u043b\u043a|\u043e\u0440\u0434\u0435\u0440|\u0433\u0440\u0430\u0444\u0438\u043a|\u0442\u0430\u0431\u043b\u0438\u0446|\u0440\u0435\u0439\u0442\u0438\u043d\u0433|\u0440\u0430\u043d\u0436\u0438\u0440|\u0441\u0432\u0435\u0447|\u0446\u0435\u043d\u0430|\u0440\u044b\u043d\u043e\u043a|\u0432\u043e\u043b\u0430\u0442\u0438\u043b|\u043d\u043e\u0432\u043e\u0441\u0442|\u043f\u043e\u0441\u043b\u0435\u0434\u043d|\u043f\u043b\u0430\u043d|\u0448\u0430\u0433)/i,
  /(РєРѕРґ|СЃРєСЂРёРїС‚|СЃС‚СЂР°С‚РµРі|РёРЅРґРёРєР°С‚РѕСЂ|СЂРµРґР°РєС‚РѕСЂ|РєРѕРјРїРёР»|Р±СЌРєС‚РµСЃС‚|СЃРґРµР»Рє|РѕСЂРґРµСЂ|РіСЂР°С„РёРє|С‚Р°Р±Р»РёС†|СЂРµР№С‚РёРЅРі|СЂР°РЅР¶РёСЂ|СЃРІРµС‡|С†РµРЅР°|СЂС‹РЅРѕРє|РІРѕР»Р°С‚РёР»|РЅРѕРІРѕСЃС‚|РїРѕСЃР»РµРґРЅ|РїР»Р°РЅ|С€Р°Рі)/i,
  /(РєРѕРґ|СЃРєСЂРёРїС‚|СЃС‚СЂР°С‚РµРі|РёРЅРґРёРєР°С‚РѕСЂ|СЂРµРґР°РєС‚РѕСЂ|РєРѕРјРїРёР»|Р±СЌРєС‚РµСЃС‚|СЃРґРµР»Рє|РѕСЂРґРµСЂ|РіСЂР°С„РёРє|СЃРІРµС‡|С†РµРЅР°|СЂС‹РЅРѕРє|РЅРѕРІРѕСЃС‚|РїРѕСЃР»РµРґРЅ|РїР»Р°РЅ|С€Р°Рі)/i,
]

export const isFollowUpCommand = (text: string) =>
  hasAny(text, [
    /^(?:1|1\.|1\)|2|2\.|2\)|first|second|option\s*[12]|variant\s*[12])$/i,
    /\b(do it|yes|ok|apply|continue|that|improve it|fix it|change it|patch it)\b/i,
    /(?:\u0441\u0434\u0435\u043b\u0430\u0439|\u0434\u0430|\u043e\u043a|\u043f\u0440\u043e\u0434\u043e\u043b\u0436|\u043f\u0440\u0438\u043c\u0435\u043d|\u044d\u0442\u043e|\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0438\u0437\u043c\u0435\u043d|\u043e\u0442\u043a\u0430\u0442|\u0432\u0435\u0440\u043d|\u043f\u0440\u0438\u043d\u044f\u0442)/i,
    /(СЃРґРµР»Р°Р№|РґР°|РѕРє|РїСЂРѕРґРѕР»Р¶|РїСЂРёРјРµРЅ|СЌС‚Рѕ)/i,
  ])
