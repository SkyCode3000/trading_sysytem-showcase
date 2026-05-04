import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'

export const buildOptimizerResultsScopeLabel = ({
  effectiveEvaluatedConfigs,
  resultCount,
  searchExhaustive,
  totalConfigs,
}: {
  effectiveEvaluatedConfigs: number
  resultCount: number
  searchExhaustive?: boolean | null
  totalConfigs: number
}) => {
  if (searchExhaustive === false && totalConfigs > 0) {
    return `Results (${formatOptimizerResultCount(resultCount)} of ${formatOptimizerResultCount(effectiveEvaluatedConfigs)} evaluated / ${formatOptimizerResultCount(totalConfigs)} configs)`
  }
  if (totalConfigs > 0) {
    return `Results (${formatOptimizerResultCount(resultCount)} of ${formatOptimizerResultCount(totalConfigs)} configs)`
  }
  return `Results (${formatOptimizerResultCount(resultCount)})`
}
