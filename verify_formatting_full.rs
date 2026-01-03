
use std::fs;
use std::path::PathBuf;
use std::collections::HashMap;
use serde::Deserialize;

#[derive(Debug, Deserialize)]
struct DataFile {
    bars: Vec<Bar>,
}

#[derive(Debug, Clone, Deserialize)]
struct Bar {
    time: i64,
    open: f64,
    high: f64,
    low: f64,
    close: f64,
    volume: f64,
}

fn format_float(value: f64, decimals: usize) -> f64 {
    let s = format!("{:.1$}", value, decimals);
    s.parse::<f64>().unwrap()
}

fn main() -> anyhow::Result<()> {
    let binance_path = "tests/pinescript/output/solusdt_warmup.json";
    let tv_path = "tests/pinescript/output/solusdt_tv_warmup.json";

    let binance_data: DataFile = serde_json::from_str(&fs::read_to_string(binance_path)?)?;
    let tv_data: DataFile = serde_json::from_str(&fs::read_to_string(tv_path)?)?;

    let tv_map: HashMap<i64, &Bar> = tv_data.bars.iter().map(|b| (b.time, b)).collect();

    let mut total = 0;
    let mut mismatches = 0;
    let mut perfect_matches = 0;

    println!("Checking {} bars...", binance_data.bars.len());

    for b_bar in &binance_data.bars {
        if let Some(tv_bar) = tv_map.get(&b_bar.time) {
            total += 1;
            
            let o = format_float(b_bar.open, 3);
            let h = format_float(b_bar.high, 3);
            let l = format_float(b_bar.low, 3);
            let c = format_float(b_bar.close, 3);

            let mut match_ohlc = true;
            if (o - tv_bar.open).abs() > 1e-10 { match_ohlc = false; }
            if (h - tv_bar.high).abs() > 1e-10 { match_ohlc = false; }
            if (l - tv_bar.low).abs() > 1e-10 { match_ohlc = false; }
            if (c - tv_bar.close).abs() > 1e-10 { match_ohlc = false; }

            if !match_ohlc {
                mismatches += 1;
                if mismatches <= 5 {
                    println!("Mismatch Bar {}:", b_bar.time);
                    if (o - tv_bar.open).abs() > 1e-10 { println!("  Open: B_raw={} -> Fmt={} != TV={}", b_bar.open, o, tv_bar.open); }
                    if (h - tv_bar.high).abs() > 1e-10 { println!("  High: B_raw={} -> Fmt={} != TV={}", b_bar.high, h, tv_bar.high); }
                    if (l - tv_bar.low).abs() > 1e-10 { println!("  Low:  B_raw={} -> Fmt={} != TV={}", b_bar.low, l, tv_bar.low); }
                    if (c - tv_bar.close).abs() > 1e-10 { println!("  Close: B_raw={} -> Fmt={} != TV={}", b_bar.close, c, tv_bar.close); }
                }
            } else {
                perfect_matches += 1;
            }
        }
    }

    println!("Total checked: {}", total);
    println!("Perfect OHLC matches (using format!): {}", perfect_matches);
    println!("Mismatches: {}", mismatches);

    if mismatches == 0 {
        println!("SUCCESS: All OHLC values match perfectly with format! method.");
    } else {
        println!("FAILURE: Still have mismatches.");
    }

    Ok(())
}
