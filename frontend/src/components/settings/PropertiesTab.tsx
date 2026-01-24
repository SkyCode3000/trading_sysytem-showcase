import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { DEFAULT_STRATEGY_PROPERTIES, useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import { NumericInput, SettingsCheckbox } from './SettingsControls'

export default function PropertiesTab() {
  const { strategyProperties, setStrategyProperty } = useAppStore(
    (state) => ({
      strategyProperties: state.strategyProperties,
      setStrategyProperty: state.setStrategyProperty,
    }),
    shallow
  )

  const props = strategyProperties || DEFAULT_STRATEGY_PROPERTIES

  const selectClass = "h-8 rounded-[6px] border border-[hsl(var(--border))] bg-[hsl(var(--accent))] px-2.5 pr-7 text-[13px] text-[hsl(var(--foreground))] shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] focus:border-[hsl(var(--primary))] focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 cursor-pointer appearance-none"
  const selectIconClass = "pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[hsl(var(--muted-foreground))]"
  const labelClass = "text-[13px] text-[hsl(var(--foreground))]"
  const mutedTextClass = "text-[13px] text-[hsl(var(--muted-foreground))]"

  const InfoIcon = () => (
    <span className="flex h-3.5 w-3.5 items-center justify-center rounded-full border border-[hsl(var(--border))] text-[9px] text-[hsl(var(--muted-foreground))]">
      i
    </span>
  )

  const Row = ({
    label,
    children,
    showInfo = true,
  }: {
    label: string
    children: ReactNode
    showInfo?: boolean
  }) => (
    <div className="flex items-center h-9">
      <span className={`flex-shrink-0 w-[170px] ${labelClass}`}>{label}</span>
      <div className="flex items-center gap-2">
        {children}
        {showInfo && <InfoIcon />}
      </div>
    </div>
  )

  return (
    <div className="text-[hsl(var(--foreground))]">
      {/* Main properties */}
      <div className="px-4 pt-4 pb-2 space-y-1">
        <Row label="Initial capital">
          <NumericInput
            value={props.initialCapital}
            onChange={(value) => setStrategyProperty('initialCapital', Math.trunc(value))}
            showStepper={false}
            className="w-[96px]"
          />
        </Row>

        <Row label="Base currency">
          <div className="relative w-[90px]">
            <select
              value={props.baseCurrency}
              onChange={(e) => setStrategyProperty('baseCurrency', e.target.value)}
              className={selectClass}
            >
              <option value="Default">Default</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
              <option value="JPY">JPY</option>
            </select>
            <ChevronDown className={selectIconClass} />
          </div>
        </Row>

        <Row label="Default order size">
          <NumericInput
            value={props.orderSize}
            onChange={(value) => setStrategyProperty('orderSize', value)}
            showStepper={false}
            className="w-[96px]"
          />
          <div className="relative w-[100px]">
            <select
              value={props.orderSizeType}
              onChange={(e) => setStrategyProperty('orderSizeType', e.target.value)}
              className={selectClass}
            >
              <option value="contracts">Quantity</option>
              <option value="percent">% equity</option>
              <option value="cash">Cash</option>
            </select>
            <ChevronDown className={selectIconClass} />
          </div>
        </Row>

        <Row label="Pyramiding">
          <NumericInput
            value={props.pyramiding}
            min={0}
            onChange={(value) => setStrategyProperty('pyramiding', Math.trunc(value))}
            showStepper={false}
            className="w-[96px]"
          />
          <span className={mutedTextClass}>orders</span>
        </Row>
      </div>

      {/* Cost Simulation */}
      <div className="border-t border-[hsl(var(--border))] mt-2">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          Cost Simulation
        </div>
        <div className="px-4 pb-2 space-y-1">
          <Row label="Commission">
            <NumericInput
              value={props.commission}
              step={0.01}
              onChange={(value) => setStrategyProperty('commission', value)}
              showStepper={false}
              className="w-[96px]"
            />
            <div className="relative w-[64px]">
              <select
                value={props.commissionType}
                onChange={(e) => setStrategyProperty('commissionType', e.target.value)}
                className={selectClass}
              >
                <option value="%">%</option>
                <option value="fixed">$</option>
              </select>
              <ChevronDown className={selectIconClass} />
            </div>
          </Row>

          <Row label="Verify price for limit orders">
            <NumericInput
              value={props.verifyPriceTicks}
              min={0}
              onChange={(value) => setStrategyProperty('verifyPriceTicks', Math.trunc(value))}
              showStepper={false}
              className="w-[96px]"
            />
            <span className={mutedTextClass}>ticks</span>
          </Row>

          <Row label="Slippage">
            <NumericInput
              value={props.slippage}
              min={0}
              onChange={(value) => setStrategyProperty('slippage', Math.trunc(value))}
              showStepper={false}
              className="w-[96px]"
            />
            <span className={mutedTextClass}>ticks</span>
          </Row>
        </div>
      </div>

      {/* Margin */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          Margin
        </div>
        <div className="px-4 pb-2 space-y-1">
          <Row label="Margin for long positions">
            <NumericInput
              value={props.marginLong}
              min={0}
              onChange={(value) => setStrategyProperty('marginLong', value)}
              showStepper={false}
              className="w-[96px]"
            />
            <span className={mutedTextClass}>%</span>
          </Row>

          <Row label="Margin for short positions">
            <NumericInput
              value={props.marginShort}
              min={0}
              onChange={(value) => setStrategyProperty('marginShort', value)}
              showStepper={false}
              className="w-[96px]"
            />
            <span className={mutedTextClass}>%</span>
          </Row>
        </div>
      </div>

      {/* Recalculate */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          Recalculate
        </div>
        <div className="px-4 pb-2 space-y-2">
          <SettingsCheckbox
            checked={props.recalcAfterFill}
            onChange={(checked) => setStrategyProperty('recalcAfterFill', checked)}
            className="h-8"
            labelClassName={labelClass}
          >
            <span className="flex items-center gap-2">
              <span>After order is filled</span>
              <InfoIcon />
            </span>
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.recalcOnTick}
            onChange={(checked) => setStrategyProperty('recalcOnTick', checked)}
            className="h-8"
            labelClassName={labelClass}
          >
            <span className="flex items-center gap-2">
              <span>On every tick</span>
              <InfoIcon />
            </span>
          </SettingsCheckbox>
        </div>
      </div>

      {/* Fill Orders */}
      <div className="border-t border-[hsl(var(--border))]">
        <div className="px-4 py-2 text-[11px] text-[hsl(var(--muted-foreground))] uppercase tracking-wider">
          Fill Orders
        </div>
        <div className="px-4 pb-2 space-y-2">
          <SettingsCheckbox
            checked={props.fillBarMagnifier}
            onChange={(checked) => setStrategyProperty('fillBarMagnifier', checked)}
            className="h-8"
            labelClassName={labelClass}
          >
            <span className="flex items-center gap-2">
              <span>Using bar magnifier</span>
              <InfoIcon />
            </span>
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.fillOnBarClose}
            onChange={(checked) => setStrategyProperty('fillOnBarClose', checked)}
            className="h-8"
            labelClassName={labelClass}
          >
            <span className="flex items-center gap-2">
              <span>On bar close</span>
              <InfoIcon />
            </span>
          </SettingsCheckbox>

          <SettingsCheckbox
            checked={props.fillStandardOhlc}
            onChange={(checked) => setStrategyProperty('fillStandardOhlc', checked)}
            className="h-8"
            labelClassName={labelClass}
          >
            <span className="flex items-center gap-2">
              <span>Using standard OHLC</span>
              <InfoIcon />
            </span>
          </SettingsCheckbox>
        </div>
      </div>
    </div>
  )
}
