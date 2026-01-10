use std::str::FromStr;
fn main() {
    let s = "12907851.82000001";
    let v = f64::from_str(s).unwrap();
    println!("{:0.17}", v);
    println!("{:x}", v.to_bits());
}
