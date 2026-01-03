fn main() {
    let cases: Vec<(f64, &str)> = vec![
        (3.2985, "3.299"),
        (3.8575, "3.857"),
        (4.8865, "4.886"),
        (4.7435, "4.744"),
    ];

    for (val, expected) in cases {
        let rounded = (val * 1000.0).round() / 1000.0;
        println!("Value: {:.20}", val);
        println!("  x1000: {:.20}", val * 1000.0);
        println!("  Round: {:.20}", (val * 1000.0).round());
        println!("  Final: {:.3}", rounded);
        println!("  Exp:   {}", expected);
        
        // Also try format! approach
        let formatted = format!("{:.3}", val);
        println!("  Fmt:   {}", formatted);
        println!();
    }
}