use super::*;

impl DataProvider {
    pub(in crate::data) async fn load_seed_bars(
        &self,
        source: &str,
        symbol: &str,
    ) -> Result<Vec<Bar>, DataError> {
        let mut path = std::path::PathBuf::from("data");
        path.push("seed");
        if source.starts_with("file:") {
            let raw = source.trim_start_matches("file:");
            path = std::path::PathBuf::from(raw);
        } else if source.ends_with(".csv") {
            path = std::path::PathBuf::from(source);
        } else {
            path.push(source);
            path.push(format!("{symbol}.csv"));
        }
        let content =
            std::fs::read_to_string(&path).map_err(|e| DataError::InvalidRequest(e.to_string()))?;
        Ok(parse_seed_csv(&content))
    }
}
