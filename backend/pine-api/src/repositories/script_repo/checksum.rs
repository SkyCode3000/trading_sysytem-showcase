use sha2::{Digest, Sha256};

pub(super) fn compute_checksum(code: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(code.as_bytes());
    let output = hasher.finalize();
    hex::encode(output)
}
