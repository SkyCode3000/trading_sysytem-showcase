import { useEffect, useState, type ReactNode } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import { useI18n } from '../../i18n'
import { DEFAULT_STRATEGY_PROPERTIES, useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import { NumericInput, SettingsCheckbox } from './SettingsControls'
import Select from '../ui/Select'

export default function PropertiesTab() {
  const { t } = useI18n()
  const { strategyProperties, setStrategyProperty, autoRecalculateInputs } = useAppStore(
    (state) => ({
      strategyProperties: state.strategyProperties,
      setStrategyProperty: state.setStrategyProperty,
      autoRecalculateInputs: state.autoRecalculateInputs,
    }),
    shallow
  )
  const [autoRunRevision, setAutoRunRevision] = useState(0)

  const props = strategyProperties || DEFAULT_STRATEGY_PROPERTIES

  const labelClass = "text-[13px] text-[hsl(var(--foreground))]"
  const mutedTextClass = "text-[13px] text-[hsl(var(--muted-foreground))]"

  useEffect(() => {
    if (!autoRecalculateInputs || autoRunRevision === 0) return
    const timer = window.setTimeout(() => {
      void runBacktest({ historyScope: 'loaded' })
    }, 350)
    return () => window.clearTimeout(timer)
  }, [autoRecalculateInputs, autoRunRevision])

  const updateProperty = <K extends keyof typeof props>(key: K, value: (typeof props)[K]) => {
    setStrategyProperty(key, value)
    setAutoRunRevision((current) => current + 1)
  }

  const Row = ({
    label,
    children,
  }: {
    label: string
    children: ReactNode
  }) => (
    <div className="flex items-center h-9">
      <span className={`flex-shrink-0 w-[170px] ${labelClass}`}>{label}</span>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )

  return (
    <div className="text-[hsl(var(--foreground))]">
      {/* Main properties */}
      <div className="px-4 pt-4 pb-2 space-y-1">
        <Row label={t('settings.properties.initialCapital')}>
          <NumericInput
            value={props.initialCapital}
            onChange={(value) => updateProperty('initialCapital', Math.trunc(value))}
            stepperVisibility="always"
            size="sm"
            className="w-[96px]"
          />
        </Row>

        <Row label={t('settings.properties.baseCurrency')}>
          <Select
            value={props.baseCurrency}
            onChange={(e) => updateProperty('baseCurrency', e.target.value)}
            className="h-8 w-[90px] rounded-[6px] bg-[hsl(var(--accent))] px-2.5 py-0 text-[13px] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus-visible:ring-0"
          >
            <option value="Default">{t('settings.common.default')}</option>
            <option value="USD">USD</option>
            <option value="EUR">EUR</option>
            <option value="GBP">GBP</option>
            <option value="JPY">JPY</option>
          </Select>
        </Row>

        <Row label={t('settings.properties.defaultOrderSize')}>
          <NumericInput
            value={props.orderSize}
            onChange={(value) => updateProperty('orderSize', value)}
            stepperVisibility="always"
            size="sm"
            className="w-[96px]"
          />
          <Select
            value={props.orderSizeType}
            onChange={(e) => updateProperty('orderSizeType', e.target.value)}
            className="h-8 w-[100px] rounded-[6px] bg-[hsl(var(--accent))] px-2.5 py-0 text-[13px] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus-visible:ring-0"
          >
            <option value="contracts">{t('settings.properties.quantity')}</option>
            <option value="percent">{t('settings.properties.percentEquity')}</option>
            <option value="cash">{t('settings.properties.cash')}</option>
          </Select>
        </Row>

        <Row label={t('settings.properties.pyramiding')}>
          <NumericInput
            value={props.pyramiding}
            min={0}
            onChange={(value) => updateProperty('pyramiding', Math.trunc(value))}
            stepperVisibility="always"
            size="sm"
            className="w-[96px]"
          />
          <span className={mutedTextClass}>{t('settings.properties.orders')}</span>
        </Row>
      </div>

      {/* Cost Simulation */}
      <div className="border-t border-[hsl(var(--border))] mt-2">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          {t('settings.properties.costSimulation')}
        </div>
        <div className="px-4 pb-2 space-y-1">
          <Row label={t('settings.properties.commission')}>
            <NumericInput
              value={props.commission}
              step={0.01}
              onChange={(value) => updateProperty('commission', value)}
              stepperVisibility="always"
              size="sm"
              className="w-[96px]"
            />
            <Select
              value={props.commissionType}
              onChange={(e) => updateProperty('commissionType', e.target.value)}
              className="h-8 w-[64px] rounded-[6px] bg-[hsl(var(--accent))] px-2.5 py-0 text-[13px] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus-visible:ring-0"
            >
              <option value="%">%</option>
              <option value="fixed">$</option>
            </Select>
          </Row>

          <Row label={t('settings.properties.verifyPrice')}>
            <NumericInput
              value={props.verifyPriceTicks}
              min={0}
              onChange={(value) => updateProperty('verifyPriceTicks', Math.trunc(value))}
              stepperVisibility="always"
              size="sm"
              className="w-[96px]"
            />
            <span className={mutedTextClass}>{t('settings.properties.ticks')}</span>
          </Row>

          <Row label={t('settings.properties.slippage')}>
            <NumericInput
              value={props.slippage}
              min={0}
              onChange={(value) => updateProperty('slippage', Math.trunc(value))}
              stepperVisibility="always"
              size="sm"
              className="w-[96px]"
            />
            <span className={mutedTextClass}>{t('settings.properties.ticks')}</span>
          </Row>
        </div>
      </div>

      {/* Margin */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          {t('settings.properties.margin')}
        </div>
        <div className="px-4 pb-2 space-y-1">
          <Row label={t('settings.properties.marginLong')}>
            <NumericInput
              value={props.marginLong}
              min={0}
              onChange={(value) => updateProperty('marginLong', value)}
              stepperVisibility="always"
              size="sm"
              className="w-[96px]"
            />
            <span className={mutedTextClass}>%</span>
          </Row>

          <Row label={t('settings.properties.marginShort')}>
            <NumericInput
              value={props.marginShort}
              min={0}
              onChange={(value) => updateProperty('marginShort', value)}
              stepperVisibility="always"
              size="sm"
              className="w-[96px]"
            />
            <span className={mutedTextClass}>%</span>
          </Row>
        </div>
      </div>

      {/* Recalculate */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          {t('settings.properties.recalculate')}
        </div>
        <div className="grid grid-cols-2 gap-2.5 px-4 pb-3" data-testid="properties-recalculate-grid">
          <SettingsCheckbox
            checked={props.recalcAfterFill}
            onChange={(checked) => updateProperty('recalcAfterFill', checked)}
            layout="card"
            labelClassName={labelClass}
          >
            {t('settings.properties.afterOrderFilled')}
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.recalcOnTick}
            onChange={(checked) => updateProperty('recalcOnTick', checked)}
            layout="card"
            labelClassName={labelClass}
          >
            {t('settings.properties.onEveryTick')}
          </SettingsCheckbox>
        </div>
      </div>

      {/* Fill Orders */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          {t('settings.properties.fillOrders')}
        </div>
        <div className="grid grid-cols-2 gap-2.5 px-4 pb-3" data-testid="properties-fill-orders-grid">
          <SettingsCheckbox
            checked={props.fillBarMagnifier}
            onChange={(checked) => updateProperty('fillBarMagnifier', checked)}
            layout="card"
            labelClassName={labelClass}
          >
            {t('settings.properties.usingBarMagnifier')}
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.fillOnBarClose}
            onChange={(checked) => updateProperty('fillOnBarClose', checked)}
            layout="card"
            labelClassName={labelClass}
          >
            {t('settings.properties.onBarClose')}
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.fillStandardOhlc}
            onChange={(checked) => updateProperty('fillStandardOhlc', checked)}
            layout="card"
            labelClassName={labelClass}
          >
            {t('settings.properties.usingStandardOhlc')}
          </SettingsCheckbox>
        </div>
      </div>
    </div>
  )
}
