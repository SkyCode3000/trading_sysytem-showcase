use super::*;

#[derive(Debug, Clone)]
pub struct CompilerConfig {
    /// Max lookback period
    pub max_lookback: usize,
    /// Enable strict mode
    pub strict_mode: bool,
    /// IR cache size
    pub cache_size: usize,
    /// Library search paths
    pub library_paths: Vec<PathBuf>,
}

impl Default for CompilerConfig {
    fn default() -> Self {
        Self {
            max_lookback: 5000,
            strict_mode: false,
            cache_size: 100,
            library_paths: Vec::new(),
        }
    }
}

impl CompilerConfig {
    /// Load compiler config from environment variables
    pub fn from_env() -> Self {
        let mut config = Self::default();
        if let Ok(paths) = env::var("PINE_LIBRARY_PATHS") {
            config.library_paths = env::split_paths(&paths).collect();
        }
        config
    }
}
