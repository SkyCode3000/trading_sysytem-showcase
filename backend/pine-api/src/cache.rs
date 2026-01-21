//! Cache store with optional Redis backend and in-memory TTL.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use redis::aio::ConnectionManager;
use redis::AsyncCommands;
use serde::de::DeserializeOwned;
use serde::Serialize;
use tokio::sync::{Mutex, RwLock};
use tracing::warn;

use crate::config::{CacheConfig, RedisConfig};

#[derive(Debug, Clone)]
struct CacheEntry {
    value: Vec<u8>,
    expires_at: Instant,
    inserted_at: Instant,
}

pub struct CacheStore {
    redis: Mutex<Option<ConnectionManager>>,
    memory: RwLock<HashMap<String, CacheEntry>>,
    key_prefix: String,
    local_max_entries: usize,
}

impl CacheStore {
    pub async fn new(redis: &RedisConfig, cache: &CacheConfig) -> Self {
        let redis_conn = if let Some(url) = redis.url.as_deref() {
            let client = match redis::Client::open(url) {
                Ok(client) => client,
                Err(err) => {
                    warn!("Redis client init failed: {}", err);
                    return Self::new_in_memory(cache, &redis.key_prefix);
                }
            };
            let connect = ConnectionManager::new(client);
            match tokio::time::timeout(
                Duration::from_secs(redis.connect_timeout_secs),
                connect,
            )
            .await
            {
                Ok(Ok(manager)) => Some(manager),
                Ok(Err(err)) => {
                    warn!("Redis connection failed: {}", err);
                    None
                }
                Err(_) => {
                    warn!("Redis connection timed out.");
                    None
                }
            }
        } else {
            None
        };

        Self {
            redis: Mutex::new(redis_conn),
            memory: RwLock::new(HashMap::new()),
            key_prefix: redis.key_prefix.clone(),
            local_max_entries: cache.local_max_entries,
        }
    }

    pub fn new_in_memory(cache: &CacheConfig, key_prefix: &str) -> Self {
        Self {
            redis: Mutex::new(None),
            memory: RwLock::new(HashMap::new()),
            key_prefix: key_prefix.to_string(),
            local_max_entries: cache.local_max_entries,
        }
    }

    pub async fn get_json<T>(&self, key: &str, ttl_secs: u64) -> Option<T>
    where
        T: DeserializeOwned,
    {
        let namespaced = self.namespaced(key);
        if let Some(payload) = self.get_local(&namespaced).await {
            return serde_json::from_slice(&payload).ok();
        }

        let payload = self.get_redis(&namespaced).await?;
        self.store_local(&namespaced, payload.clone(), ttl_secs)
            .await;
        serde_json::from_slice(&payload).ok()
    }

    pub async fn set_json<T>(&self, key: &str, value: &T, ttl_secs: u64)
    where
        T: Serialize,
    {
        if ttl_secs == 0 {
            return;
        }
        let namespaced = self.namespaced(key);
        let payload = match serde_json::to_vec(value) {
            Ok(payload) => payload,
            Err(err) => {
                warn!("Cache serialize failed for {}: {}", key, err);
                return;
            }
        };
        self.store_local(&namespaced, payload.clone(), ttl_secs)
            .await;
        self.set_redis(&namespaced, payload, ttl_secs).await;
    }

    pub async fn del(&self, key: &str) {
        let namespaced = self.namespaced(key);
        {
            let mut memory = self.memory.write().await;
            memory.remove(&namespaced);
        }
        let mut redis = self.redis.lock().await;
        if let Some(conn) = redis.as_mut() {
            if let Err(err) = conn.del::<_, ()>(&namespaced).await {
                warn!("Redis delete failed for {}: {}", key, err);
            }
        }
    }

    pub async fn cleanup(&self) {
        let now = Instant::now();
        let mut memory = self.memory.write().await;
        memory.retain(|_, entry| entry.expires_at > now);

        if self.local_max_entries > 0 && memory.len() > self.local_max_entries {
            let mut entries: Vec<(String, Instant)> = memory
                .iter()
                .map(|(key, entry)| (key.clone(), entry.inserted_at))
                .collect();
            entries.sort_by_key(|(_, inserted)| *inserted);
            let overflow = memory.len() - self.local_max_entries;
            for (key, _) in entries.into_iter().take(overflow) {
                memory.remove(&key);
            }
        }
    }

    fn namespaced(&self, key: &str) -> String {
        format!("{}:{}", self.key_prefix, key)
    }

    async fn get_local(&self, key: &str) -> Option<Vec<u8>> {
        let now = Instant::now();
        {
            let memory = self.memory.read().await;
            if let Some(entry) = memory.get(key) {
                if entry.expires_at > now {
                    return Some(entry.value.clone());
                }
            }
        }
        let mut memory = self.memory.write().await;
        if let Some(entry) = memory.get(key) {
            if entry.expires_at <= now {
                memory.remove(key);
            }
        }
        None
    }

    async fn store_local(&self, key: &str, value: Vec<u8>, ttl_secs: u64) {
        if ttl_secs == 0 {
            return;
        }
        let now = Instant::now();
        let expires_at = now + Duration::from_secs(ttl_secs);
        let entry = CacheEntry {
            value,
            expires_at,
            inserted_at: now,
        };
        let mut memory = self.memory.write().await;
        memory.insert(key.to_string(), entry);
    }

    async fn get_redis(&self, key: &str) -> Option<Vec<u8>> {
        let mut redis = self.redis.lock().await;
        let conn = redis.as_mut()?;
        match conn.get::<_, Option<Vec<u8>>>(key).await {
            Ok(Some(value)) => Some(value),
            Ok(None) => None,
            Err(err) => {
                warn!("Redis get failed for {}: {}", key, err);
                None
            }
        }
    }

    async fn set_redis(&self, key: &str, value: Vec<u8>, ttl_secs: u64) {
        let mut redis = self.redis.lock().await;
        let conn = match redis.as_mut() {
            Some(conn) => conn,
            None => return,
        };
        if let Err(err) = conn.set_ex::<_, _, ()>(key, value, ttl_secs).await {
            warn!("Redis set failed for {}: {}", key, err);
        }
    }
}
