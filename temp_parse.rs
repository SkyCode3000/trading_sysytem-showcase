use std::str::FromStr;
fn main() {
    let s = "8187688.49";
    let v: f64 = serde_json::from_str(s).unwrap();
    println!("serde_json: {:.15}", v);
    let v2 = f64::from_str(s).unwrap();
    println!("from_str: {:.15}", v2);
}
