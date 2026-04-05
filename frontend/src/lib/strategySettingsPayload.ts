import { DEFAULT_STRATEGY_PROPERTIES, type StrategyProperties } from '../store/appStore'

const mapOrderSizeType = (value: string): string | null => {
  const normalized = value.trim().toLowerCase()
  switch (normalized) {
    case 'contracts':
    case 'contract':
    case 'quantity':
      return 'contracts'
    case 'percent':
    case '%':
    case 'percent_of_equity':
      return 'percent_of_equity'
    case 'cash':
    case 'currency':
      return 'cash'
    default:
      return null
  }
}

const mapCommissionType = (value: string): string | null => {
  const normalized = value.trim().toLowerCase()
  switch (normalized) {
    case '%':
    case 'percent':
      return 'percent'
    case '$':
    case 'fixed':
    case 'cash_per_order':
    case 'per_order':
      return 'cash_per_order'
    case 'cash_per_contract':
    case 'per_contract':
    case 'contract':
      return 'cash_per_contract'
    default:
      return null
  }
}

export const buildStrategySettingsPayload = (props: StrategyProperties | null | undefined) => {
  const settings = props ?? DEFAULT_STRATEGY_PROPERTIES
  const payload: Record<string, unknown> = {
    initial_capital: Math.max(0, Number(settings.initialCapital) || 0),
    slippage: Math.max(0, Math.trunc(Number(settings.slippage) || 0)),
    pyramiding: Math.max(0, Math.trunc(Number(settings.pyramiding) || 0)),
    process_orders_on_close: Boolean(settings.fillOnBarClose),
    calc_on_every_tick: Boolean(settings.recalcOnTick),
    calc_on_order_fills: Boolean(settings.recalcAfterFill),
    use_bar_magnifier: Boolean(settings.fillBarMagnifier),
    fill_orders_on_standard_ohlc: Boolean(settings.fillStandardOhlc),
  }

  const qtyType = mapOrderSizeType(settings.orderSizeType)
  if (qtyType) {
    payload.default_qty_type = qtyType
    payload.default_qty_value = Number(settings.orderSize) || 0
  }

  const commissionType = mapCommissionType(settings.commissionType)
  if (commissionType) {
    payload.commission_type = commissionType
    payload.commission_value = Number(settings.commission) || 0
  }

  if (settings.baseCurrency && settings.baseCurrency !== 'Default') {
    payload.currency = settings.baseCurrency
  }

  if (Number(settings.verifyPriceTicks) > 0) {
    payload.backtest_fill_limits_assumption = Number(settings.verifyPriceTicks)
  }
  if (Number(settings.marginLong) > 0) {
    payload.margin_long = Number(settings.marginLong)
  }
  if (Number(settings.marginShort) > 0) {
    payload.margin_short = Number(settings.marginShort)
  }

  const cleaned = Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  )
  return Object.keys(cleaned).length > 0 ? cleaned : undefined
}
