import { Loader2 } from 'lucide-react'
import { useI18n } from '../../i18n'
import Select from '../ui/Select'
import { formatPrice, type OrModel } from './settingsModalConfig'

type OpenRouterModelSelectProps = {
  value: string
  onChange: (value: string) => void
  models: OrModel[]
  loading?: boolean
  error?: string | null
  disabled?: boolean
  searchPlaceholder?: string
}

export default function OpenRouterModelSelect({
  disabled,
  error,
  loading = false,
  models,
  onChange,
  searchPlaceholder,
  value,
}: OpenRouterModelSelectProps) {
  const { t } = useI18n()
  const selectedModel = models.find((item) => item.id === value)

  return (
    <div className="space-y-2">
      <Select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        searchable
        searchPlaceholder={searchPlaceholder ?? t('settings.llm.searchModels')}
        disabled={disabled || (loading && models.length === 0)}
      >
        {models.length === 0 ? (
          <option value={value}>{value}</option>
        ) : (
          models.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name ? `${item.name} - ${item.id}` : item.id}
            </option>
          ))
        )}
      </Select>
      {loading ? (
        <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 size={13} className="animate-spin" />
          {t('settings.llm.loadingModels')}
        </div>
      ) : null}
      {error ? <p className="text-xs text-[hsl(var(--tv-red))]">{error}</p> : null}
      {selectedModel ? (
        <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.34)] px-4 py-3 text-xs text-muted-foreground">
          <div className="font-medium text-foreground">{selectedModel.name ?? selectedModel.id}</div>
          <div className="mt-1 font-mono text-[11px]">{selectedModel.id}</div>
          {selectedModel.context_length ? (
            <div className="mt-2">
              {t('settings.llm.contextWindow', {
                count: (selectedModel.context_length / 1000).toFixed(0),
              })}
            </div>
          ) : null}
          {selectedModel.pricing ? (
            <div className="mt-1">
              {t('settings.llm.pricing', {
                input: formatPrice(selectedModel.pricing.prompt, t('common.free')),
                output: formatPrice(selectedModel.pricing.completion, t('common.free')),
              })}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
