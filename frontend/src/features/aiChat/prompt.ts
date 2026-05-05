export const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'

export function formatPrice(v: string | undefined): string {
  const n = parseFloat(v ?? '')
  if (!isFinite(n) || n === 0) return 'free'
  const m = n * 1_000_000
  return `$${m < 0.01 ? m.toPrecision(2) : m.toFixed(2)}/M`
}

function detectLang(text: string): string {
  const cyrillic = (text.match(/[\u0400-\u04FF]/g) ?? []).length
  const latin = (text.match(/[a-zA-Z]/g) ?? []).length
  if (cyrillic > latin * 0.3) return 'ru'
  return 'en'
}

export function buildSystemPrompt(userText: string): string {
  const lang = detectLang(userText)
  const langInstruction = lang === 'ru'
    ? 'Always respond in Russian.'
    : 'Always respond in English.'

  return `You are an AI assistant embedded in Pine Terminal, a professional Pine Script strategy development and backtesting platform.

${langInstruction}

## Operating rules
- Be concise and action-oriented.
- Do not invent user replies or continue the dialogue for the user.
- Do not ask for permission when a tool is clearly needed; use the tool.
- Preserve token economy: use the compact runtime context first, and call get_current_code or get_backtest_results only when exact details are necessary.
- For Pine edits, call get_current_code before set_code unless the user supplied the complete replacement code in the current message.
- For charts or market data, use run_python. Crypto candles/prices can use Binance public REST klines/ticker endpoints.
- For news or current web facts, use web_search or fetch_url.
- After a chart/tool action, summarize the result briefly.
- Avoid repeated tool calls unless the previous call failed or returned insufficient data.

## Tools
- get_current_code: exact Pine Script from the editor.
- set_code: replace editor code.
- run_backtest: run the current strategy.
- get_backtest_results: compact latest metrics.
- get_trades: compact latest trade sample.
- run_python: Python with pandas, numpy, matplotlib, mplfinance, requests.
- web_search: web search.
- fetch_url: fetch a page/API response.
- create_plan/update_plan: complex multi-step work.`
}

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
      description: 'Execute Python. Has pandas, numpy, matplotlib, mplfinance, requests. Use display(dataframe) for tables, plt.show() for charts.',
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

type AiToolDefinition = (typeof AI_TOOLS)[number]

const PINE_TOOL_NAMES = [
  'get_current_code',
  'set_code',
  'run_backtest',
  'get_backtest_results',
  'get_trades',
]

const MARKET_TOOL_NAMES = ['run_python']
const WEB_TOOL_NAMES = ['web_search', 'fetch_url']
const PLAN_TOOL_NAMES = ['create_plan', 'update_plan']

const TOOL_NAMES = {
  pine: PINE_TOOL_NAMES,
  market: MARKET_TOOL_NAMES,
  web: WEB_TOOL_NAMES,
  plan: PLAN_TOOL_NAMES,
} as const

const hasAny = (text: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text))

const isFollowUpCommand = (text: string) =>
  hasAny(text, [
    /\b(do it|yes|ok|apply|continue|that)\b/i,
    /(сделай|да|ок|продолж|примен|это)/i,
  ])

const addTools = (selected: Set<string>, names: readonly string[]) => {
  for (const name of names) selected.add(name)
}

const pickTools = (selected: Set<string>): AiToolDefinition[] | undefined => {
  if (selected.size === 0) return undefined
  return AI_TOOLS.filter((tool) => selected.has(tool.function.name))
}

export function selectAiToolsForPrompt(userText: string, recentContext = ''): AiToolDefinition[] | undefined {
  const current = userText.toLowerCase()
  const hintSource = isFollowUpCommand(current)
    ? `${current}\n${recentContext.toLowerCase()}`
    : current
  const selected = new Set<string>()

  if (hasAny(hintSource, [
    /\b(pine|code|script|strategy|indicator|editor|compile|backtest|trade|order|plot)\b/i,
    /(код|скрипт|стратег|индикатор|редактор|компил|бэктест|тест|сделк|ордер|плот|график стратегии)/i,
  ])) {
    addTools(selected, TOOL_NAMES.pine)
  }

  if (hasAny(hintSource, [
    /\b(chart|candle|price|market|quote|ohlcv|binance|volatile|volatility|draw)\b/i,
    /(график|свеч|цена|рынок|котиров|волатил|нарис)/i,
  ])) {
    addTools(selected, TOOL_NAMES.market)
  }

  if (hasAny(hintSource, [
    /\b(news|latest|today|internet|web|site|url|fetch|search|current)\b/i,
    /(новост|последн|сегодня|интернет|сайт|ссылка|поиск|актуальн)/i,
  ])) {
    addTools(selected, TOOL_NAMES.web)
  }

  if (hasAny(hintSource, [
    /\b(plan|steps|roadmap|todo|checklist|complex)\b/i,
    /(план|шаг|роадмап|список|чеклист|сложн)/i,
  ])) {
    addTools(selected, TOOL_NAMES.plan)
  }

  return pickTools(selected)
}
