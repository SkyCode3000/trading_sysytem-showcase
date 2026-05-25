use super::*;

#[test]
fn test_symbolinfo_metadata_parse() {
    let json = r#"{"timezone":"UTC","symbols":[{"symbol":"BTCUSDT","baseAsset":"BTC","quoteAsset":"USDT","filters":[{"filterType":"PRICE_FILTER","tickSize":"0.00100000"}]}]}"#;
    let info: ExchangeInfo = serde_json::from_str(json).unwrap();
    let meta = info.symbols[0].metadata(info.timezone.as_deref());
    assert_eq!(meta.mintick, Some(0.001));
    assert_eq!(meta.minmove, Some(1));
    assert_eq!(meta.pricescale, Some(1000));
    assert_eq!(meta.basecurrency.as_deref(), Some("BTC"));
    assert_eq!(meta.currency.as_deref(), Some("USDT"));
    assert_eq!(meta.timezone.as_deref(), Some("UTC"));
}

#[test]
fn test_symbol_metadata_integer_tick_size() {
    let meta = SymbolMetadata::from_tick_size("1.00000000").unwrap();
    assert_eq!(meta.mintick, Some(1.0));
    assert_eq!(meta.minmove, Some(1));
    assert_eq!(meta.pricescale, Some(1));
}

#[test]
fn test_bars_cover_request_rejects_gapped_end_only_windows() {
    let bars = vec![
        Bar {
            time: 0,
            open: 1.0,
            high: 1.0,
            low: 1.0,
            close: 1.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 60_000,
            open: 2.0,
            high: 2.0,
            low: 2.0,
            close: 2.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 180_000,
            open: 3.0,
            high: 3.0,
            low: 3.0,
            close: 3.0,
            close_time: None,
            volume: 1.0,
        },
    ];

    assert!(!bars_cover_request(
        &bars,
        "1m",
        None,
        Some(179_999),
        Some(3)
    ));
}

#[test]
fn test_bars_cover_request_rejects_gapped_latest_windows() {
    let bars = vec![
        Bar {
            time: 0,
            open: 1.0,
            high: 1.0,
            low: 1.0,
            close: 1.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 60_000,
            open: 2.0,
            high: 2.0,
            low: 2.0,
            close: 2.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 180_000,
            open: 3.0,
            high: 3.0,
            low: 3.0,
            close: 3.0,
            close_time: None,
            volume: 1.0,
        },
    ];

    assert!(!bars_cover_request(&bars, "1m", None, None, Some(3)));
}

#[test]
fn test_bars_cover_request_accepts_contiguous_end_only_windows() {
    let bars = vec![
        Bar {
            time: 0,
            open: 1.0,
            high: 1.0,
            low: 1.0,
            close: 1.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 60_000,
            open: 2.0,
            high: 2.0,
            low: 2.0,
            close: 2.0,
            close_time: None,
            volume: 1.0,
        },
        Bar {
            time: 120_000,
            open: 3.0,
            high: 3.0,
            low: 3.0,
            close: 3.0,
            close_time: None,
            volume: 1.0,
        },
    ];

    assert!(bars_cover_request(
        &bars,
        "1m",
        None,
        Some(179_999),
        Some(3)
    ));
}
