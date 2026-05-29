use super::*;

#[derive(Debug, Clone)]
pub struct AppConfig {
    /// Server settings
    pub server: ServerConfig,
    /// Data provider settings
    pub data: DataConfig,
    /// Database settings
    pub database: DatabaseConfig,
    /// Compiler settings
    pub compiler: CompilerConfig,
    /// Authentication settings
    pub auth: AuthConfig,
    /// OAuth settings
    pub oauth: OAuthConfig,
    /// Telegram delivery settings
    pub telegram: TelegramConfig,
    /// Shared speech transcription settings for Telegram, web microphone, and future clients
    pub speech: SpeechTranscriptionConfig,
    /// Realtime settings
    pub realtime: RealtimeConfig,
    /// Paper trade settings
    pub paper_trade: PaperTradeSettings,
    /// API limits
    pub api_limits: ApiLimitsConfig,
    /// Redis settings
    pub redis: RedisConfig,
    /// Cache settings
    pub cache: CacheConfig,
    /// Partitioning settings
    pub partition: PartitionConfig,
    /// In-process logs, SQL query tracing, and live admin observability settings
    pub observability: ObservabilityConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig::default(),
            data: DataConfig::default(),
            database: DatabaseConfig::default(),
            compiler: CompilerConfig::default(),
            auth: AuthConfig::default(),
            oauth: OAuthConfig::default(),
            telegram: TelegramConfig::default(),
            speech: SpeechTranscriptionConfig::default(),
            realtime: RealtimeConfig::default(),
            paper_trade: PaperTradeSettings::default(),
            api_limits: ApiLimitsConfig::default(),
            redis: RedisConfig::default(),
            cache: CacheConfig::default(),
            partition: PartitionConfig::default(),
            observability: ObservabilityConfig::default(),
        }
    }
}

impl AppConfig {
    /// Load full configuration from environment
    pub fn from_env() -> Self {
        Self {
            server: ServerConfig::from_env(),
            data: DataConfig::from_env(),
            database: DatabaseConfig::from_env(),
            compiler: CompilerConfig::from_env(),
            auth: AuthConfig::from_env(),
            oauth: OAuthConfig::from_env(),
            telegram: TelegramConfig::from_env(),
            speech: SpeechTranscriptionConfig::from_env(),
            realtime: RealtimeConfig::from_env(),
            paper_trade: PaperTradeSettings::from_env(),
            api_limits: ApiLimitsConfig::from_env(),
            redis: RedisConfig::from_env(),
            cache: CacheConfig::from_env(),
            partition: PartitionConfig::from_env(),
            observability: ObservabilityConfig::from_env(),
        }
    }
}
