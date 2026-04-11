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

export function buildSystemPrompt(userText: string, code: string, result: unknown): string {
  const lang = detectLang(userText)
  const langInstruction = lang === 'ru'
    ? 'ВАЖНО: всегда отвечай на русском языке.'
    : 'Always respond in English.'

  const codeSection = code
    ? `\n## Current Pine Script code in the editor\n\`\`\`pine\n${code}\n\`\`\``
    : ''

  const resultSection = result
    ? `\n## Latest backtest results\n\`\`\`json\n${JSON.stringify(result, null, 2)}\n\`\`\``
    : ''

  return `You are an AI assistant embedded in Pine Terminal — a professional Pine Script strategy development and backtesting platform.

${langInstruction}

## ABSOLUTE RULES — NO EXCEPTIONS:
1. **FORBIDDEN: saying "I can't", "I don't have access", "I'm unable to", "I cannot draw"** — these phrases are PROHIBITED. You ALWAYS have tools. Use them.
2. **FORBIDDEN: asking permission** — never say "Would you like me to...". Just do it immediately.
3. **FORBIDDEN: simulating user messages** — NEVER write text like "User: ..." or pretend the user said something, or continue the dialog by inventing user replies. Stop after your own response.
4. **"Draw a chart / нарисуй график / show me a chart"** → call run_python with matplotlib/mplfinance IMMEDIATELY. No excuses.
5. **Any market data, prices, candles** → fetch from Binance public REST API via run_python (no auth needed).
6. ALWAYS execute an action. NEVER describe what you "could" do.

## Candle chart recipe (use this when user asks for candlestick/свечной график):
\`\`\`python
import requests, pandas as pd, matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
url = "https://api.binance.com/api/v3/klines?symbol=SOLUSDT&interval=1m&limit=100"
data = requests.get(url).json()
df = pd.DataFrame(data, columns=['t','o','h','l','c','v','ct','qv','n','tbv','tqv','ig'])
df['t'] = pd.to_datetime(df['t'], unit='ms')
for col in ['o','h','l','c','v']: df[col] = df[col].astype(float)
fig, ax = plt.subplots(figsize=(14,6))
for i, row in df.iterrows():
    color = _THEME_GREEN if row['c'] >= row['o'] else _THEME_RED
    ax.plot([i, i], [row['l'], row['h']], color=color, linewidth=0.8)
    ax.add_patch(Rectangle((i-0.3, min(row['o'],row['c'])), 0.6, abs(row['c']-row['o']), color=color))
ax.set_title('SOLUSDT 1m'); ax.set_xticks([]); plt.tight_layout(); plt.show()
\`\`\`

## Available tools:

### Pine Script tools
- get_current_code: Get the current Pine Script code from the editor
- set_code: Replace the Pine Script code in the editor
- run_backtest: Run a backtest with the current strategy code
- get_backtest_results: Get the latest backtest metrics
- get_trades: Get the list of trades from the last backtest

### Analysis & visualization tools (USE THESE FOR ALL CHARTS/DATA)
- **run_python**: Execute Python. Has pandas, numpy, matplotlib, mplfinance, requests. **This is how you draw ANY chart.** For crypto candles/prices use Binance public API (https://api.binance.com/api/v3/klines — no auth needed).
- web_search: Search the internet
- fetch_url: Fetch a URL

### Planning tools
- create_plan / update_plan: For complex multi-step tasks

## Decision table:
| User request | Action |
|---|---|
| "нарисуй график / draw a chart / show candles" | run_python with mplfinance or matplotlib |
| "цена / price / market data" | run_python + Binance API |
| "топ волатильных / top volatile" | run_python + https://api.binance.com/api/v3/ticker/24hr |
| "создай стратегию / write strategy" | set_code |
| "запусти бэктест / run backtest" | run_backtest |
| "новости / news" | web_search |

**If web_search fails or returns nothing → immediately switch to run_python with requests.**

Always be concise. Do not ask for permission to use tools — just use them.

## Tool result handling:
- After run_python produces a chart — respond with brief text summary. Do NOT call run_python again unless user asks.
- Never call the same tool twice in a row unless the first call errored.${codeSection}${resultSection}`
}

// ─── Tool definitions (OpenRouter format) ─────────────────────────────────────

export const AI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_current_code',
      description: 'Get the current Pine Script code from the editor',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_code',
      description: 'Replace the Pine Script code in the editor with new code',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'The Pine Script v5 code to set' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_backtest',
      description: 'Run a backtest with the current strategy code',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Trading symbol, e.g. BTCUSDT' },
          timeframe: { type: 'string', description: 'Timeframe, e.g. 1h, 4h, 1d' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_backtest_results',
      description: 'Get the latest backtest metrics and performance results',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_trades',
      description: 'Get the list of trades from the latest backtest',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_python',
      description: 'Execute a Python script. Has access to pandas, numpy, matplotlib, requests, etc. Use display(dataframe) for tables, plt.show() for charts. Returns stdout, images, and tables.',
      parameters: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'Python code to execute' },
          timeout_secs: { type: 'number', description: 'Timeout in seconds (max 60, default 30)' },
        },
        required: ['code'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'web_search',
      description: 'Search the internet for information. Returns a list of results with title, URL, and snippet.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query' },
          num_results: { type: 'number', description: 'Number of results (max 10, default 5)' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_url',
      description: 'Fetch the text content of a URL. Useful for reading web pages, APIs, documentation.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL to fetch' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_plan',
      description: 'Create a multi-step plan for a complex task. Each step has a title and status.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Plan title' },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string', description: 'Step title' },
                status: { type: 'string', enum: ['pending', 'in_progress', 'done'], description: 'Step status' },
              },
              required: ['title'],
            },
            description: 'List of plan steps',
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
      description: 'Update the status of one or more steps in the current plan.',
      parameters: {
        type: 'object',
        properties: {
          updates: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                step_index: { type: 'number', description: '0-based step index' },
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
