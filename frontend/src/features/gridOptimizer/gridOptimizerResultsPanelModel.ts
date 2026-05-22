import type { TranslationKey } from '../../i18n'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'

type ResultsPanelTranslate = (
  key: TranslationKey,
  values?: Record<string, string | number>,
) => string

export const buildOptimizerResultsScopeLabel = ({
  effectiveEvaluatedConfigs,
  resultCount,
  searchExhaustive,
  t,
  totalConfigs,
}: {
  effectiveEvaluatedConfigs: number
  resultCount: number
  searchExhaustive?: boolean | null
  t: ResultsPanelTranslate
  totalConfigs: number
}) => {
  const formattedResultCount = formatOptimizerResultCount(resultCount)
  if (searchExhaustive === false && totalConfigs > 0) {
    return t('scan.results.scope.evaluated', {
      evaluatedCount: formatOptimizerResultCount(effectiveEvaluatedConfigs),
      resultCount: formattedResultCount,
      totalCount: formatOptimizerResultCount(totalConfigs),
    })
  }
  if (totalConfigs > 0) {
    return t('scan.results.scope.configs', {
      resultCount: formattedResultCount,
      totalCount: formatOptimizerResultCount(totalConfigs),
    })
  }
  return t('scan.results.scope.simple', { resultCount: formattedResultCount })
}
