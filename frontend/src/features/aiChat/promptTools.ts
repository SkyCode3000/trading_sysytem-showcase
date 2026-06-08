import type { AiResponseMode } from './types'
import { DEFAULT_AI_RESPONSE_MODE } from './promptConfig'
import {
  BALANCED_PATTERNS,
  CHART_SWITCH_PATTERN,
  CRYPTO_PAIR_PATTERN,
  MARKET_FORECAST_PATTERN,
  MARKET_VOLUME_PATTERN,
  POWER_PATTERNS,
  RU_CHART_SWITCH_PATTERN,
  RU_MARKET_FORECAST_PATTERN,
  RU_MARKET_VOLUME_PATTERN,
  hasAny,
  isFollowUpCommand,
  requiresStrategyAudit,
} from './promptMatchers'

export const AI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_current_code',
      description: 'Get the exact current Pine Script code from the editor. Use only when exact source is required.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_code',
      description: 'Replace the Pine Script code in the editor with new code.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Complete Pine Script v5 code to set.' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_code_patch',
      description: 'Apply small exact replacements to the current Pine Script editor code. Prefer this over set_code for localized edits.',
      parameters: {
        type: 'object',
        properties: {
          expected_code_hash: {
            type: 'string',
            description: 'Optional current code hash from compact context or get_current_code. Patch is rejected if stale.',
          },
          replacements: {
            type: 'array',
            description: 'Sequential exact text replacements.',
            items: {
              type: 'object',
              properties: {
                find: { type: 'string', description: 'Exact text to find in the current editor code.' },
                replace: { type: 'string', description: 'Replacement text.' },
                replace_all: { type: 'boolean', description: 'Replace every occurrence instead of the first one.' },
              },
              required: ['find', 'replace'],
            },
          },
        },
        required: ['replacements'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_backtest',
      description: 'Run a backtest with the current strategy code.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Trading symbol, e.g. BTCUSDT.' },
          timeframe: { type: 'string', description: 'Timeframe, e.g. 1h, 4h, 1d.' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_backtest_results',
      description: 'Get compact latest backtest metrics and performance results.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_trades',
      description: 'Get a compact sample of trades from the latest backtest.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_python',
      description: 'Execute Python. Has pandas, numpy, matplotlib, mplfinance, requests. Use display(dataframe) for tables, plt.show() for charts, ranked_bar_chart(labels, values, ...) for polished ranked bar charts, market_volatility_chart(...) for current pair volatility charts, market_volume_chart(...) for current pair volume/liquidity charts, market_volatility_rows(...) for pair volatility tables, and market_volume_rows(...) for pair volume tables.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Python code to execute.' },
          timeout_secs: { type: 'number', description: 'Timeout in seconds, max 60, default 30.' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the internet. Returns title, URL, and snippet results.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query.' },
          num_results: { type: 'number', description: 'Number of results, max 10, default 5.' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'switch_chart',
      description: 'Switch the app chart to a market symbol and optional timeframe. Use only when the user explicitly asks to open, show, switch, or go to a symbol/pair/coin on the chart.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Market symbol, e.g. SOLUSDT.' },
          timeframe: { type: 'string', description: 'Optional timeframe, e.g. 15m, 1h, 4h, 1d.' },
        },
        required: ['symbol'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch compact text content from a URL.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL to fetch.' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_plan',
      description: 'Create a multi-step plan for complex work.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Plan title.' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Step title.' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'], description: 'Step status.' },
              },
              required: ['title'],
            },
            description: 'List of plan steps.',
          },
        },
        required: ['title', 'steps'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_plan',
      description: 'Update the status of one or more plan steps.',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step_index: { type: 'number', description: '0-based step index.' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'] },
              },
              required: ['step_index', 'status'],
            },
          },
        },
        required: ['updates'],
      },
    },
  },
]

export type AiToolDefinition = (typeof AI_TOOLS)[number]

const PINE_TOOL_NAMES = [
  'get_current_code',
  'set_code_patch',
  'set_code',
  'run_backtest',
  'get_backtest_results',
  'get_trades',
]

const MARKET_TOOL_NAMES = ['run_python']
const WEB_TOOL_NAMES = ['web_search', 'fetch_url']
const CHART_TOOL_NAMES = ['switch_chart']
const PLAN_TOOL_NAMES = ['create_plan', 'update_plan']

const TOOL_NAMES = {
  pine: PINE_TOOL_NAMES,
  market: MARKET_TOOL_NAMES,
  web: WEB_TOOL_NAMES,
  chart: CHART_TOOL_NAMES,
  plan: PLAN_TOOL_NAMES,
} as const

const addTools = (selected: Set<string>, names: readonly string[]) => {
  for (const name of names) selected.add(name)
}

const pickTools = (selected: Set<string>): AiToolDefinition[] | undefined => {
  if (selected.size === 0) return undefined
  return Array.from(selected)
    .map((name) => AI_TOOLS.find((tool) => tool.function.name === name))
    .filter((tool): tool is AiToolDefinition => Boolean(tool))
}

export function selectAiResponseMode(userText: string, recentContext = ''): AiResponseMode {
  const text = userText.toLowerCase()
  const hintSource = isFollowUpCommand(text)
    ? `${text}\n${recentContext.toLowerCase()}`
    : text

  if (userText.length > 2_500 || hasAny(hintSource, POWER_PATTERNS)) {
    return 'power'
  }

  if (requiresStrategyAudit(hintSource)) {
    return 'balanced'
  }

  if (hasAny(hintSource, BALANCED_PATTERNS)) {
    return 'balanced'
  }

  return DEFAULT_AI_RESPONSE_MODE
}

export function selectAiToolsForPrompt(
  userText: string,
  recentContext = '',
  mode: AiResponseMode = selectAiResponseMode(userText, recentContext),
): AiToolDefinition[] | undefined {
  if (mode === 'power') return AI_TOOLS

  const current = userText.toLowerCase()
  const hintSource = isFollowUpCommand(current)
    ? `${current}\n${recentContext.toLowerCase()}`
    : current
  const selected = new Set<string>()

  if (requiresStrategyAudit(hintSource) || hasAny(hintSource, [
    /\b(improve|fix|change|edit|apply|patch|rewrite|optimize)\b.*\b(code|pine|script|strategy|indicator)\b/i,
    /(?:\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0434\u043e\u0431\u0430\u0432|\u0438\u0437\u043c\u0435\u043d|\u043f\u0435\u0440\u0435\u043f\u0438\u0448|\u043e\u043f\u0442\u0438\u043c\u0438\u0437|\u043f\u0430\u0442\u0447).*(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442)/i,
    /(?:\u043e\u0442\u043a\u0430\u0442|\u0432\u0435\u0440\u043d|\u043f\u0440\u0438\u043c\u0435\u043d|\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0438\u0437\u043c\u0435\u043d).*(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442)/i,
    /\b(pine|code|script|strategy|indicator|editor|compile|backtest|trade|order|plot)\b/i,
    /(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442|\u0440\u0435\u0434\u0430\u043a\u0442\u043e\u0440|\u043a\u043e\u043c\u043f\u0438\u043b|\u0431\u044d\u043a\u0442\u0435\u0441\u0442|\u0441\u0434\u0435\u043b\u043a|\u043e\u0440\u0434\u0435\u0440)/i,
    /(РєРѕРґ|СЃРєСЂРёРїС‚|СЃС‚СЂР°С‚РµРі|РёРЅРґРёРєР°С‚РѕСЂ|СЂРµРґР°РєС‚РѕСЂ|РєРѕРјРїРёР»|Р±СЌРєС‚РµСЃС‚|С‚РµСЃС‚|СЃРґРµР»Рє|РѕСЂРґРµСЂ|РїР»РѕС‚|РіСЂР°С„РёРє СЃС‚СЂР°С‚РµРіРёРё)/i,
  ])) {
    addTools(selected, TOOL_NAMES.pine)
  }

  if (hasAny(hintSource, [
    CRYPTO_PAIR_PATTERN,
    MARKET_FORECAST_PATTERN,
    RU_MARKET_FORECAST_PATTERN,
    MARKET_VOLUME_PATTERN,
    RU_MARKET_VOLUME_PATTERN,
    /\b(chart|candles?|price|market|quote|ohlcv|binance|volatile|volatility|draw)\b/i,
    /\b(table|ranking|rank|compare)\b/i,
    /(?:\u0433\u0440\u0430\u0444\u0438\u043a|\u0442\u0430\u0431\u043b\u0438\u0446|\u0440\u0435\u0439\u0442\u0438\u043d\u0433|\u0440\u0430\u043d\u0436\u0438\u0440|\u0441\u0432\u0435\u0447|\u0446\u0435\u043d\u0430|\u0440\u044b\u043d\u043e\u043a|\u043a\u043e\u0442\u0438\u0440\u043e\u0432|\u0432\u043e\u043b\u0430\u0442\u0438\u043b|\u043d\u0430\u0440\u0438\u0441|\u043f\u043e\u043a\u0430\u0436\u0438|\u0441\u0440\u0430\u0432\u043d\u0438)/i,
    /(РіСЂР°С„РёРє|С‚Р°Р±Р»РёС†|СЂРµР№С‚РёРЅРі|СЂР°РЅР¶РёСЂ|СЃРІРµС‡|С†РµРЅР°|СЂС‹РЅРѕРє|РєРѕС‚РёСЂРѕРІ|РІРѕР»Р°С‚РёР»|РІРѕР»РѕС‚РёР»|РЅР°СЂРёСЃ|РЅРёСЂРёСЃ|РїРѕРєР°Р¶Рё|СЃСЂР°РІРЅРё)/i,
    /(РіСЂР°С„РёРє|СЃРІРµС‡|С†РµРЅР°|СЂС‹РЅРѕРє|РєРѕС‚РёСЂРѕРІ|РІРѕР»Р°С‚РёР»|РЅР°СЂРёСЃ)/i,
  ])) {
    addTools(selected, TOOL_NAMES.market)
  }

  if (hasAny(hintSource, [
    MARKET_FORECAST_PATTERN,
    RU_MARKET_FORECAST_PATTERN,
    /\b(news|latest|today|internet|web|site|url|fetch|search|current)\b/i,
    /(РЅРѕРІРѕСЃС‚|РїРѕСЃР»РµРґРЅ|СЃРµРіРѕРґРЅСЏ|РёРЅС‚РµСЂРЅРµС‚|СЃР°Р№С‚|СЃСЃС‹Р»Рє|РїРѕРёСЃРє|Р°РєС‚СѓР°Р»СЊРЅ)/i,
    /(РЅРѕРІРѕСЃС‚|РїРѕСЃР»РµРґРЅ|СЃРµРіРѕРґРЅСЏ|РёРЅС‚РµСЂРЅРµС‚|СЃР°Р№С‚|СЃСЃС‹Р»РєР°|РїРѕРёСЃРє|Р°РєС‚СѓР°Р»СЊРЅ)/i,
  ])) {
    addTools(selected, TOOL_NAMES.web)
  }

  if (hasAny(hintSource, [
    CHART_SWITCH_PATTERN,
    RU_CHART_SWITCH_PATTERN,
  ])) {
    addTools(selected, TOOL_NAMES.chart)
  }

  if (hasAny(hintSource, [
    /\b(plan|steps|roadmap|todo|checklist|complex)\b/i,
    /(РїР»Р°РЅ|С€Р°Рі|СЂРѕР°РґРјР°Рї|СЃРїРёСЃРѕРє|С‡РµРєР»РёСЃС‚|СЃР»РѕР¶РЅ)/i,
  ])) {
    addTools(selected, TOOL_NAMES.plan)
  }

  return pickTools(selected)
}
