import type { AiChatRequestMessage, InputSchemaItem } from '../../lib/api'
import { resolveInputParamType } from '../../lib/pineInputs'
import { buildAiGridFillTarget } from './aiGridFillDensity'
import type { AiGridFillPromptOptions } from './aiGridFillTypes'

const compactInputSchema = (inputSchema: InputSchemaItem[]) =>
  inputSchema.map((input) => ({
    id: input.id,
    title: input.title,
    type: resolveInputParamType(input),
    default: input.default_value,
    min: input.min,
    max: input.max,
    step: input.step,
    options: input.options,
  }))

const MAX_STRATEGY_SOURCE_CHARS = 12_000

export const compactStrategySourceForGridFill = (code?: string) => {
  const normalized = String(code ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
  if (!normalized) {
    return {
      source: null,
      chars: 0,
      truncated: false,
    }
  }
  if (normalized.length <= MAX_STRATEGY_SOURCE_CHARS) {
    return {
      source: normalized,
      chars: normalized.length,
      truncated: false,
    }
  }

  const half = Math.floor((MAX_STRATEGY_SOURCE_CHARS - 96) / 2)
  return {
    source: `${normalized.slice(0, half).trimEnd()}\n\n/* source truncated for token budget */\n\n${normalized
      .slice(-half)
      .trimStart()}`,
    chars: normalized.length,
    truncated: true,
  }
}

export function buildAiGridFillMessages({
  scriptName,
  scriptCode,
  inputSchema,
  scope,
  target = buildAiGridFillTarget(scope),
}: AiGridFillPromptOptions): AiChatRequestMessage[] {
  const strategySource = compactStrategySourceForGridFill(scriptCode)
  const payload = {
    task: 'Fill a safe optimizer parameter grid for a Pine strategy scan.',
    script_name: scriptName,
    strategy_source: strategySource.source,
    strategy_source_meta: {
      included: Boolean(strategySource.source),
      chars: strategySource.chars,
      truncated: strategySource.truncated,
    },
    scope,
    target_grid_density: {
      min_input_combinations: target.minInputCombinations,
      preferred_input_combinations: target.preferredInputCombinations,
      max_input_combinations: target.maxInputCombinations,
      market_slots: target.marketSlots,
      max_total_configs: target.maxTotalConfigs,
    },
    allowed_input_ids: inputSchema.map((input) => input.id),
    rules: [
      'Return JSON only. No markdown.',
      'Use strategy_source to understand the actual entry, exit, risk, filter, and position-management logic before choosing parameters.',
      'Prefer inputs that directly affect strategy.entry, strategy.order, strategy.exit, strategy.close, risk controls, filters, or regime detection.',
      'CRITICAL: params[].id must be copied exactly from allowed_input_ids / inputs[].id.',
      'Never put input title, Pine variable name, display label, or translated label in params[].id.',
      'If unsure, choose fewer parameters but keep every params[].id exact.',
      'Choose only important strategy parameters.',
      'Prefer 2 to 6 enabled parameters.',
      'Final enabled grid must land between min_input_combinations and max_input_combinations whenever possible.',
      'Aim near preferred_input_combinations without exceeding max_input_combinations.',
      'If the grid would be below min_input_combinations, widen min/max ranges or reduce numeric step.',
      'Avoid single-value numeric params unless the parameter must be intentionally fixed.',
      'For numeric params return min, max, step.',
      'For enum/bool/timeframe params return options.',
      'For percent offset inputs include low values near 0.1%-0.5%; many valid limit strategies stop trading if the lower edge starts too high.',
      'For stop loss percent inputs include a wider tail up to roughly 8%-12% when allowed.',
      'For time stop minute inputs include 0 (disabled) and daily-scale values such as 1440 when allowed.',
      'Do not include readonly/color/source params unless they have explicit options.',
    ],
    response_schema: {
      summary: 'short explanation',
      estimated_input_combinations: target.preferredInputCombinations,
      params: [
        {
          id: inputSchema[0]?.id ?? 'copy_exact_id_from_allowed_input_ids',
          enabled: true,
          min: 1,
          max: 10,
          step: 1,
          options: ['optional for select inputs'],
        },
      ],
    },
    bad_examples: [
      { id: 'Entry Offset %', reason: 'title was used instead of exact id' },
      { id: 'percentEnter variable', reason: 'Pine variable/label was used instead of exact id' },
    ],
    inputs: compactInputSchema(inputSchema),
  }

  return [
    {
      role: 'system',
      content:
        'You are a cautious quant optimization assistant. Produce compact JSON for an optimizer grid. Never return prose outside JSON.',
    },
    {
      role: 'user',
      content: JSON.stringify(payload),
    },
  ]
}
