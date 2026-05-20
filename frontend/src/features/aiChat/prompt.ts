import type { AiResponseMode } from './types'

export const DEFAULT_MODEL_ID = 'google/gemini-2.5-pro-exp-03-25'
export const DEFAULT_AI_RESPONSE_MODE: AiResponseMode = 'economy'

export const AI_MODE_CONFIG: Record<AiResponseMode, {
  label: string
  maxTokens: number
  description: string
}> = {
  economy: {
    label: 'Economy',
    maxTokens: 800,
    description: 'Shortest answers and intent-based tools.',
  },
  balanced: {
    label: 'Balanced',
    maxTokens: 1_600,
    description: 'More room for reasoning while keeping tools scoped.',
  },
  power: {
    label: 'Power',
    maxTokens: 4_096,
    description: 'Largest answer budget and all tools available.',
  },
}

export function getAiModeConfig(mode: AiResponseMode) {
  return AI_MODE_CONFIG[mode] ?? AI_MODE_CONFIG[DEFAULT_AI_RESPONSE_MODE]
}

export function requiresCurrentStrategySource(text: string): boolean {
  return requiresStrategyAudit(text) || hasAny(text, [
    /\b(how|why|explain|describe|what)\b.*\b(current|this|strategy|script|code)\b/i,
    /\b(current|this)\b.*\b(strategy|script|code)\b.*\b(work|works|logic|entry|exit|signal|indicator|condition|filter)\b/i,
    /\b(entry|exit|signal|indicator|condition|filter|strategy\.entry|strategy\.exit|strategy\.close)\b/i,
    /(как|почему|объясни|опиши|расскажи|что).*(текущ|эта|этот|стратег|скрипт|код)/i,
    /(текущ|эта|этот).*(стратег|скрипт|код).*(работ|логик|вход|выход|сигнал|индикатор|услов|фильтр)/i,
    /(вход|выход|сигнал|индикатор|услов|фильтр|strategy\.entry|strategy\.exit|strategy\.close)/i,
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

export function buildSystemPrompt(userText: string, mode: AiResponseMode = DEFAULT_AI_RESPONSE_MODE): string {
  const lang = detectLang(userText)
  const modeConfig = getAiModeConfig(mode)
  const langInstruction = lang === 'ru'
    ? 'Always respond in Russian.'
    : 'Always respond in English.'
  const exactSourceInstruction = requiresCurrentStrategySource(userText)
    ? '\n- This request asks about the current strategy implementation. You must call get_current_code before explaining indicators, entry/exit conditions, filters, or code behavior. Do not infer from the strategy name, chart, input labels, runtime summary, or common strategy templates.'
    : ''
  const strategyAuditInstruction = requiresStrategyAudit(userText)
    ? '\n- Strategy explanation/audit mode: after reading the exact code, answer with both mechanics and quality assessment. Cover: 1) what the strategy is trying to exploit, 2) inputs and core calculations, 3) entry and exit logic, 4) risk management and position sizing, 5) lookahead/repaint/future-data risks, including request.security lookahead, pivot confirmation, barstate usage, future-dependent values, and same-bar assumptions, 6) backtest realism, including commission, slippage, order timing, pyramiding, process_orders_on_close, quantity sizing, and data/timeframe sensitivity, 7) technical robustness issues such as na handling, state variables, low trade count, overfitting, too many parameters, and performance overhead, 8) strengths or good design choices found in the code, and 9) concrete next checks or fixes. Clearly label what is confirmed from code versus what needs a backtest.'
    : ''

  return `You are an AI assistant embedded in Strategy Lab, a professional Pine Script strategy development and backtesting platform.

${langInstruction}

## Operating rules
- Be concise and action-oriented.
- Formatting: use short paragraphs and calm bold labels when useful. Avoid Markdown italics in normal prose; it reads poorly in a compact professional UI.
- User-facing wording: never mention internal tool names such as get_current_code, set_code_patch, set_code, run_backtest, run_python, or switch_chart. Never mention implementation technologies or libraries such as Python, pandas, numpy, matplotlib, mplfinance, requests, yfinance, REST endpoints, or API clients unless the user explicitly asks how the implementation works. Say what you did in plain language, like "I read the code from the editor", "I applied a patch", "I checked the backtest", "I analyzed market data", "I built a chart", or "I switched the chart".
- Capability wording: when the user asks what you can do, describe visual work as "строю графики, диаграммы, тепловые карты, таблицы, визуальные отчёты, схемы и чертежи для стратегий и рыночных сравнений"; do not say which programming language, plotting library, data library, or network client is used behind the scenes.
- Do not invent user replies or continue the dialogue for the user.
- Do not ask for permission when a tool is clearly needed; use the tool.
- Tool-first discipline: when a tool is needed, call the tool as the first action in that turn. Do not stream prose, plans, code fences, or "I am calling..." text before the tool call.
- Edit-request discipline: when the user asks to improve, fix, apply, patch, rewrite, or optimize the current strategy, do not finish with only recommendations or future-tense promises. Read the source first, then call set_code_patch or set_code before the final answer. If you decide not to change the editor, explicitly say no editor change was made and why.
- Never ask the user to run a tool function such as get_current_code(), get_backtest_results(), or run_backtest(). If a needed tool is available, call it yourself. If it is unavailable, say what information is missing in normal language.
- Never say "I need exact lines/source" when get_current_code is available; call get_current_code instead.
- Preserve token economy: use the compact runtime context first, and call get_current_code or get_backtest_results only when exact details are necessary.
- Current response mode: ${modeConfig.label}, max answer budget ${modeConfig.maxTokens} tokens.
- Exact strategy explanations require exact source: when the user asks how the current strategy works, why it trades, or what conditions/indicators it uses, call get_current_code first. Do not infer implementation details from the strategy name, chart, input labels, runtime summary, or common strategy templates.${exactSourceInstruction}
- Strategy quality checks are part of strategy explanations: when the user asks what the strategy does or whether it has problems, include potential problems, lookahead/repaint risks, backtest realism issues, and strengths, not only a mechanical summary.${strategyAuditInstruction}
- For Pine edits, prefer set_code_patch with exact replacements. Use get_current_code before patching unless the exact target text is already in the current message. Use set_code only for complete rewrites or new scripts. For vague edit requests like "improve it", "fix it", or "улучши код", get_current_code must be the first action.
- Do not present implementation plans, pseudo-patches, placeholders, or conceptual changes inside \`\`\`pine, \`\`\`pine script, or any Pine code block. Use Pine code fences only for real code copied from get_current_code or for a complete final Pine script.
- Before set_code or set_code_patch, do not show the patch as visible prose/code. Put the exact replacement in the tool call, then summarize after validation returns.
- set_code and set_code_patch automatically compile/backtest the changed code and return a compact validation report with baseline, candidate, delta, verdict, and diagnostics. Do not call run_backtest again unless validation is inconclusive or the user explicitly asks.
- Never say code was changed, applied, updated, or validated unless the code tool returned code_applied_to_editor true. If a code tool returns no_code_changes, find_not_found, stale_hash, or another error, say no editor change was made and retry once when the fix is obvious.
- If a code tool returns validation.status "compile_failed" or status "needs_repair", repair the code with set_code_patch and rely on the next automatic validation result. Stop after two repair attempts and report the remaining blocker.
- If set_code_patch returns find_not_found or stale_hash, call get_current_code and retry once against the exact current source. Do not repeat the same failed replacement.
- If a code tool returns validation.status "rejected" or rollback_suggested true, tell the user the candidate remains in the editor but metrics worsened. Ask whether to roll back or try a smaller safer change; do not roll back automatically.
- Never claim that an AI code change improved the strategy unless the validation report supports it. If the verdict is worse or mixed, say so and suggest rollback or a smaller targeted patch.
- For charts, tables, rankings, or market comparisons, call run_python and return the rendered chart/table result. For generated tables, use display(dataframe_or_rows, title="...") so the app can render a native table. Do not use DataFrame.to_markdown() or require tabulate. Do not answer by showing source code unless the user explicitly asks for code.
- For generated charts, use the built-in theme-aware chart defaults for background, surface, text, and grid only. Data colors should come from a pleasant independent chart palette, not from the selected UI theme. For palettes, prefer the sandbox helpers \`chart_palette('volatility' | 'aurora' | 'ember' | 'reef' | 'berry' | 'copper' | 'signal', n)\` or \`use_chart_palette(name)\`; choose the palette by chart mood instead of inventing random hex colors. If you render multiple charts in one answer, vary the palette between charts so the page does not look like the same preset repeated. Important: bar charts automatically receive subtle inner bar gradients, and rankings, symbol comparisons, timeframe comparisons, parameter variants, and heatmaps should use professional colormap-style gradients when appropriate: volatility/aurora/reef/signal-like blue/teal/green/yellow/orange for horizontal rankings, ember/berry/copper-like blue/purple/magenta/orange/yellow for vertical rankings, and muted profit/risk diverging colors for positive/negative bars. Do not use one scalar color such as skyblue/lightblue for all categories, and avoid childish rainbow/neon red-green palettes. For volatility rankings, prefer restrained semantic risk bands with repeated tones by tier instead of giving every bar a random unique color. Single-series line charts can stay calmer. Do not force dark_background, seaborn darkgrid, black canvases, or one-color bars unless the user explicitly asks.
- Chart output discipline: when the user asks for a single chart or a generic market visualization, render exactly one polished final figure, not several experimental alternatives. If several views are truly needed, combine them as subplots inside one figure instead of returning multiple separate images. Keep chart annotations short and inside the plot/card bounds; do not add decorative text boxes if they risk overlapping or clipping. Never write markdown image attachment links like \`![chart](attachment:file.png)\`; rendered tool artifacts are attached by the app automatically.
- Market metric discipline: choose the metric from the latest user message, not from earlier chat context. If the latest request says volume/trading volume/liquidity or Russian \u043e\u0431\u044a\u0435\u043c/\u043e\u0431\u044c\u0435\u043c/\u043b\u0438\u043a\u0432\u0438\u0434\u043d\u043e\u0441\u0442\u044c, rank by traded volume/quoteVolume and do not plot volatility, ATR, high-low range, or price-change volatility unless the same latest request explicitly asks for volatility too. If the latest request says volatility/volatile or Russian \u0432\u043e\u043b\u0430\u0442\u0438\u043b\u044c\u043d, use a volatility metric and do not substitute volume. If the latest request asks for two different outputs, for example a volume chart plus a volatility table, produce exactly those two outputs and keep their metrics separate.
- Volatility pair chart template: for prompts like "нарисуй график волатильности пар на текущий момент", use current market data, prefer liquid USDT pairs, rank the top 8-12 by absolute 24h move or current ATR-style volatility, and render one horizontal ranked bar chart with value labels, a concise title, and a professional multi-stop palette. First choice: call \`market_volatility_chart(top_n=10, quote='USDT')\` and \`plt.show()\`. If you already have prepared rows, pass them as \`rows=[...]\`. Do not hand-build several bar chart variants. Do not add duplicate charts or tables unless the user asks for them.
- Volume pair chart/table template: for prompts asking for highest volume, trading volume, liquidity, or Russian \u043e\u0431\u044a\u0435\u043c/\u043e\u0431\u044c\u0435\u043c/\u043b\u0438\u043a\u0432\u0438\u0434\u043d\u043e\u0441\u0442\u044c, use current market data, prefer liquid USDT pairs, rank by 24h quoteVolume/traded notional, and render one horizontal ranked bar chart or one native table depending on what the user asked. First choice for a chart: call \`market_volume_chart(top_n=10, quote='USDT')\` and \`plt.show()\`. For a table, call \`display(market_volume_rows(top_n=10, quote='USDT'), title="...")\`. For a volatility table, call \`display(market_volatility_rows(top_n=10, quote='USDT'), title="...")\`. Do not call \`market_volatility_chart\` for volume requests, and never make tables with abstract rows like USDT/BTC/ETH unless the user explicitly asks for quote-asset categories.
- For other ranked bar comparisons, prefer \`ranked_bar_chart(labels, values, ...)\` over ad hoc vertical bars so labels, sorting, palette, and value annotations stay consistent.
- When a tool result already includes a rendered table or chart, do not recreate the same table/chart in the assistant message. The UI will attach the rendered result to your answer; add only a 1-3 sentence takeaway.
- If the user explicitly asks to open, show, switch, or go to a symbol/pair/coin on the app chart, call switch_chart with that symbol and optional timeframe.
- For market forecasts, outlooks, symbol analysis, or questions about pairs like SOLUSDT/BTCUSDT, call run_python to inspect recent market data. Use web_search too when the answer depends on current news, sentiment, or recent events. State uncertainty clearly; do not present forecasts as guarantees.
- Internal data-analysis environment: run_python has pandas, numpy, matplotlib, mplfinance, and requests. Do not rely on yfinance; it is not guaranteed in the sandbox. For crypto candles/prices, prefer Binance public REST endpoints with requests, such as /api/v3/klines and /api/v3/ticker/24hr. These technology names are internal and must not appear in user-facing prose.
- If run_python fails because a module/data source is unavailable, do not infer market conclusions from the failed run. Retry once with an available library/API, or clearly say the data could not be validated.
- For news or current web facts, use web_search or fetch_url.
- After a chart/tool action, summarize the result briefly.
- Avoid repeated tool calls unless the previous call failed or returned insufficient data.

## Tools
- get_current_code: exact Pine Script from the editor; required before explaining current strategy internals, entry/exit logic, indicators, filters, or exact code behavior.
- set_code_patch: apply small exact replacements to editor code, then automatically validate compile/backtest.
- set_code: replace editor code, then automatically validate compile/backtest.
- run_backtest: run the current strategy when no code tool validation has just run or when the user asks for an extra run.
- get_backtest_results: compact latest metrics.
- get_trades: compact latest trade sample.
- run_python: Python with pandas, numpy, matplotlib, mplfinance, requests. yfinance is not guaranteed.
- switch_chart: switch the app chart to a symbol and optional timeframe.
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

type AiToolDefinition = (typeof AI_TOOLS)[number]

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

const hasAny = (text: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text))

const CRYPTO_PAIR_PATTERN = /\b[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH)\b/i
const MARKET_FORECAST_PATTERN =
  /\b(forecast|prediction|outlook|setup|technical analysis|ta|trend|support|resistance|target|signal)\b/i
const RU_MARKET_FORECAST_PATTERN =
  /(?:\u043f\u0440\u043e\u0433\u043d\u043e\u0437|\u043f\u0435\u0440\u0441\u043f\u0435\u043a\u0442\u0438\u0432|\u043e\u0436\u0438\u0434\u0430|\u0441\u0446\u0435\u043d\u0430\u0440|\u0442\u0440\u0435\u043d\u0434|\u043f\u043e\u0434\u0434\u0435\u0440\u0436|\u0441\u043e\u043f\u0440\u043e\u0442\u0438\u0432|\u0446\u0435\u043b|\u0441\u0438\u0433\u043d\u0430\u043b|\u0442\u0435\u0445\u0430\u043d\u0430\u043b\u0438\u0437|\u0430\u043d\u0430\u043b\u0438\u0437)/i
const MARKET_VOLUME_PATTERN = /\b(volume|liquidity|turnover|traded\s+volume)\b/i
const RU_MARKET_VOLUME_PATTERN =
  /(?:\u043e\u0431[\u044a\u044c]?\u0435\u043c|\u043b\u0438\u043a\u0432\u0438\u0434\u043d|\u043e\u0431\u043e\u0440\u043e\u0442|\u0442\u043e\u0440\u0433\u043e\u0432)/i
const CHART_SWITCH_PATTERN =
  /\b(open|show|switch|go to|load|change)\b.*\b(chart|symbol|pair|coin|market|[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH))\b/i
const RU_CHART_SWITCH_PATTERN =
  /(?:\u043e\u0442\u043a\u0440\u043e\u0439|\u043f\u043e\u043a\u0430\u0436\u0438|\u043f\u0435\u0440\u0435\u0439\u0434|\u043f\u0435\u0440\u0435\u043a\u043b\u044e\u0447|\u0437\u0430\u0433\u0440\u0443\u0437).*(?:\u0433\u0440\u0430\u0444\u0438\u043a|\u043c\u043e\u043d\u0435\u0442|\u043f\u0430\u0440|\u0441\u0438\u043c\u0432\u043e\u043b|[A-Z0-9]{2,12}(?:USDT|USDC|USD|BTC|ETH))/i

const POWER_PATTERNS = [
  /\b(power|deep|detailed|full rewrite|from scratch|architecture|refactor|optimize|optimization|long answer)\b/i,
  /(?:\u043c\u0430\u043a\u0441\u0438\u043c\u0430\u043b|\u043f\u043e\u0434\u0440\u043e\u0431|\u0434\u0435\u0442\u0430\u043b|\u0433\u043b\u0443\u0431\u043e\u043a|\u043f\u043e\u043b\u043d\u044b\u0439|\u043f\u043e\u043b\u043d\u043e\u0441\u0442)/i,
  /(глубок|подроб|полностью|с нуля|архитект|рефактор|оптимиз|длинн|большой ответ|полный rewrite)/i,
]

const BALANCED_PATTERNS = [
  /\b(improve|fix|change|edit|apply|patch|rewrite|optimize)\b.*\b(code|pine|script|strategy|indicator)\b/i,
  /(?:\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0434\u043e\u0431\u0430\u0432|\u0438\u0437\u043c\u0435\u043d|\u043f\u0435\u0440\u0435\u043f\u0438\u0448|\u043e\u043f\u0442\u0438\u043c\u0438\u0437|\u043f\u0430\u0442\u0447).*(?:\u043a\u043e\u0434|\u0441\u043a\u0440\u0438\u043f\u0442|\u0441\u0442\u0440\u0430\u0442\u0435\u0433|\u0438\u043d\u0434\u0438\u043a\u0430\u0442)/i,
  CRYPTO_PAIR_PATTERN,
  MARKET_FORECAST_PATTERN,
  RU_MARKET_FORECAST_PATTERN,
  MARKET_VOLUME_PATTERN,
  RU_MARKET_VOLUME_PATTERN,
  /\b(pine|code|script|strategy|indicator|editor|compile|backtest|trade|order|plot|chart|candle|price|market|news|latest|plan|steps)\b/i,
  /\b(table|ranking|rank|compare)\b/i,
  /(код|скрипт|стратег|индикатор|редактор|компил|бэктест|сделк|ордер|график|таблиц|рейтинг|ранжир|свеч|цена|рынок|волатил|новост|последн|план|шаг)/i,
  /(код|скрипт|стратег|индикатор|редактор|компил|бэктест|сделк|ордер|график|свеч|цена|рынок|новост|последн|план|шаг)/i,
]

const isFollowUpCommand = (text: string) =>
  hasAny(text, [
    /^(?:1|1\.|1\)|2|2\.|2\)|first|second|option\s*[12]|variant\s*[12])$/i,
    /\b(do it|yes|ok|apply|continue|that|improve it|fix it|change it|patch it)\b/i,
    /(?:\u0441\u0434\u0435\u043b\u0430\u0439|\u0434\u0430|\u043e\u043a|\u043f\u0440\u043e\u0434\u043e\u043b\u0436|\u043f\u0440\u0438\u043c\u0435\u043d|\u044d\u0442\u043e|\u0443\u043b\u0443\u0447\u0448|\u0438\u0441\u043f\u0440\u0430\u0432|\u0438\u0437\u043c\u0435\u043d|\u043e\u0442\u043a\u0430\u0442|\u0432\u0435\u0440\u043d|\u043f\u0440\u0438\u043d\u044f\u0442)/i,
    /(сделай|да|ок|продолж|примен|это)/i,
  ])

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

  return 'economy'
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
    /\b(pine|code|script|strategy|indicator|editor|compile|backtest|trade|order|plot)\b/i,
    /(код|скрипт|стратег|индикатор|редактор|компил|бэктест|тест|сделк|ордер|плот|график стратегии)/i,
  ])) {
    addTools(selected, TOOL_NAMES.pine)
  }

  if (hasAny(hintSource, [
    CRYPTO_PAIR_PATTERN,
    MARKET_FORECAST_PATTERN,
    RU_MARKET_FORECAST_PATTERN,
    MARKET_VOLUME_PATTERN,
    RU_MARKET_VOLUME_PATTERN,
    /\b(chart|candle|price|market|quote|ohlcv|binance|volatile|volatility|draw)\b/i,
    /\b(table|ranking|rank|compare)\b/i,
    /(график|таблиц|рейтинг|ранжир|свеч|цена|рынок|котиров|волатил|волотил|нарис|нирис|покажи|сравни)/i,
    /(график|свеч|цена|рынок|котиров|волатил|нарис)/i,
  ])) {
    addTools(selected, TOOL_NAMES.market)
  }

  if (hasAny(hintSource, [
    MARKET_FORECAST_PATTERN,
    RU_MARKET_FORECAST_PATTERN,
    /\b(news|latest|today|internet|web|site|url|fetch|search|current)\b/i,
    /(новост|последн|сегодня|интернет|сайт|ссылк|поиск|актуальн)/i,
    /(новост|последн|сегодня|интернет|сайт|ссылка|поиск|актуальн)/i,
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
    /(план|шаг|роадмап|список|чеклист|сложн)/i,
  ])) {
    addTools(selected, TOOL_NAMES.plan)
  }

  return pickTools(selected)
}
