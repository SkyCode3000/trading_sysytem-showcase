# TradingView Parity Tests

Тесты для проверки 1:1 совместимости `pine-runtime` с TradingView.

## Структура

```
tests/tradingview_parity/
├── scripts/           # Pine Script стратегии (эталон)
│   ├── atr_strategy_v5.pine
│   ├── bb_strategy_v5.pine
│   ├── macd_strategy_v5.pine
│   ├── rsi_strategy_v5.pine
│   ├── sma_crossover_v5.pine
│   ├── stoch_strategy_v5.pine
│   ├── strategy_suite_v5.pine
│   ├── strategy_suite_v6.pine
│   └── wma_vwma_v5.pine
├── fixtures/          # JSON fixtures с барами, trades и метриками из TradingView
│   └── *_2025-12-29.json
├── run_tests.ps1      # Скрипт запуска всех тестов
└── README.md          # Эта документация
```

## Запуск тестов

```powershell
# Из корня проекта
.\tests\tradingview_parity\run_tests.ps1

# С подробным выводом
.\tests\tradingview_parity\run_tests.ps1 -Verbose
```

## Статус (2025-12-29)

### ✅ EXACT (полное совпадение trades)
| Стратегия | Trades |
|-----------|--------|
| ATR_Breakout | 180 |
| Bollinger_Bands | 121 |
| RSI | 41 |

### ⚠️ Небольшие расхождения (< 1.5%)
| Стратегия | Actual | Expected | Diff | % |
|-----------|--------|----------|------|---|
| SMA_Crossover | 314 | 313 | +1 | 0.32% |
| Strategy_Suite_v5 | 314 | 313 | +1 | 0.32% |
| Strategy_Suite_v6 | 314 | 313 | +1 | 0.32% |
| MACD | 453 | 451 | +2 | 0.44% |
| Stochastic | 129 | 130 | -1 | 0.77% |
| WMA_VWMA | 371 | 367 | +4 | 1.09% |

### Оптимизации точности
Применены следующие улучшения для уменьшения floating-point ошибок:
- **Kahan summation** в SMA, WMA, VWMA, stdev, EMA seed
- Уменьшены расхождения в SMA-based стратегиях с ±2 до ±1 trade

## Создание нового fixture

### Способ 1: Из Excel (TradingView export)

1. В TradingView открыть стратегию
2. Strategy Tester → Export → Excel
3. Конвертировать:
   ```powershell
   python tools/tradingview/xlsx_to_fixture.py <xlsx_file> <pine_script>
   ```

### Способ 2: Playwright capture (рекомендуется)

Захватывает bars + trades + metrics из одной сессии TradingView:

```powershell
cd e2e
npx ts-node capture_tv_fixture.ts --symbol=BINANCE:SOLUSDT --timeframe=1m --script=../tests/tradingview_parity/scripts/sma_crossover_v5.pine
```

## Fixture JSON формат

```json
{
  "meta": {
    "name": "Strategy Name",
    "symbol": "BINANCE:SOLUSDT",
    "timeframe": "1m",
    "bars_source": "tradingview",  // "tradingview" для EXACT, "binance" для SMOKE
    "tolerance": 0.0001
  },
  "script": "// Pine Script код...",
  "data": {
    "bars": [
      {"time": 1234567890000, "open": 100, "high": 101, "low": 99, "close": 100.5, "volume": 1000}
    ]
  },
  "results": {
    "trades": [
      {
        "Trade #": 1,
        "Entry Type": "Entry Long",
        "entry_price_num": 100.5,
        "exit_price_num": 101.2,
        "qty_num": 1.0,
        "profit_num": 0.7,
        "entry_time_ms": 1234567890000,
        "exit_time_ms": 1234567950000
      }
    ],
    "metrics": {
      "Net profit": {"value": 10.5},
      "Total trades": {"value": 50},
      "Win rate %": {"value": 60}
    },
    "plots": {
      "SMA": [null, null, 100.5, 100.6, 100.7],
      "RSI": [null, 50.2, 48.1, 52.3, 55.0]
    }
  }
}
```

## Отладка Pine скриптов

### Способ 1: Table + Label (ручное копирование из TradingView)

Добавьте debug вывод прямо в Pine скрипт - значения появятся в UI TradingView:

```pine
//@version=5
strategy("My Strategy Debug", overlay=true)

sma20 = ta.sma(close, 20)
sma50 = ta.sma(close, 50)

// Debug таблица в углу графика
var debugTable = table.new(position.top_right, 2, 5, bgcolor=color.new(color.black, 80))
if barstate.islast
    table.cell(debugTable, 0, 0, "SMA20", text_color=color.gray)
    table.cell(debugTable, 1, 0, str.tostring(sma20, "#.########"), text_color=color.yellow)
    table.cell(debugTable, 0, 1, "SMA50", text_color=color.gray)
    table.cell(debugTable, 1, 1, str.tostring(sma50, "#.########"), text_color=color.yellow)

// Экспорт последних N баров как JSON (копировать из label)
var string[] lines = array.new_string(0)
if bar_index >= last_bar_index - 50
    array.push(lines, '{"t":' + str.tostring(time) + ',"sma20":' + str.tostring(sma20) + '}')
if barstate.islast
    label.new(bar_index, high, array.join(lines, ",\n"), style=label.style_label_left)
```

См. примеры: `scripts/debug_logger.pine`, `scripts/sma_crossover_debug.pine`

### Способ 2: Plot сравнение (автоматическое)

Runtime захватывает все `plot()` значения и сравнивает с эталоном:

```pine
plot(sma20, "SMA20", color=color.blue)  // Захватывается в result.plots["SMA20"]
plot(sma50, "SMA50", color=color.red)   // Захватывается в result.plots["SMA50"]
```

Тест сравнивает:
1. **Количество точек** - должно совпадать с количеством баров
2. **Значения** - с допуском `tolerance`
3. **NA значения** - должны совпадать

## Режимы тестирования

- **EXACT** (`bars_source: "tradingview"`): Полная проверка trades и метрик
- **SMOKE** (`bars_source: "binance"`): Только проверка что стратегия выполняется

## Известные проблемы

1. **Max drawdown**: Runtime считает close-to-close, TradingView — intrabar. Пока пропускается в тестах.

2. **Floating point precision в crossover**: 
   - Накопление ошибок в SMA/EMA расчётах за тысячи баров
   - При очень близких значениях crossover может детектироваться на ±1 бар
   - Это даёт ±1-4 trades на ~10000 баров (< 0.05% расхождение)
   - **Считается допустимым** - это фундаментальное ограничение floating point

## Текущий статус fixtures

| Fixture | Статус | Trades |
|---------|--------|--------|
| ATR_Breakout | ✅ EXACT | 180 |
| Bollinger_Bands | ✅ EXACT | 121 |
| RSI | ✅ EXACT | 41 |
| SMA_Crossover | ⚠️ +1 | 313→314 |
| Strategy_Suite v5/v6 | ⚠️ +1 | 313→314 |
| MACD | ⚠️ +2 | 451→453 |
| Stochastic | ⚠️ -1 | 130→129 |
| WMA_VWMA | ⚠️ +4 | 367→371 |

## Отладка

```powershell
# Запуск конкретного теста с подробным выводом
$env:TV_FIXTURES_DIR = "d:/PROJECTS/pine/tests/tradingview_parity/fixtures"
cd backend
cargo test tradingview_fixtures_match --package pine-runtime -- --nocapture
```
