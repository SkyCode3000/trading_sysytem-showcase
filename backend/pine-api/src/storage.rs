//! Strategy storage with SQLite

use rusqlite::{Connection, params, Result as SqliteResult};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

/// Strategy record
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Strategy {
    pub id: String,
    pub name: String,
    pub code: String,
    pub created_at: i64,
    pub updated_at: i64,
}

/// Strategy storage backed by SQLite
pub struct StrategyStorage {
    conn: Mutex<Connection>,
}

impl StrategyStorage {
    /// Create new storage with database file path
    pub fn new<P: AsRef<Path>>(path: P) -> SqliteResult<Self> {
        let conn = Connection::open(path)?;
        
        // Create table if not exists
        conn.execute(
            "CREATE TABLE IF NOT EXISTS strategies (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                code TEXT NOT NULL,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL
            )",
            [],
        )?;
        
        // Create index on name
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_strategies_name ON strategies(name)",
            [],
        )?;
        
        Ok(Self { conn: Mutex::new(conn) })
    }

    /// Create in-memory storage (for testing)
    pub fn in_memory() -> SqliteResult<Self> {
        Self::new(":memory:")
    }

    /// Save or update strategy
    pub fn save(&self, strategy: &Strategy) -> SqliteResult<()> {
        let conn = self.conn.lock().unwrap();
        conn.execute(
            "INSERT OR REPLACE INTO strategies (id, name, code, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                strategy.id,
                strategy.name,
                strategy.code,
                strategy.created_at,
                strategy.updated_at,
            ],
        )?;
        Ok(())
    }

    /// Get strategy by ID
    pub fn get(&self, id: &str) -> SqliteResult<Option<Strategy>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, code, created_at, updated_at FROM strategies WHERE id = ?1"
        )?;
        
        let mut rows = stmt.query(params![id])?;
        
        if let Some(row) = rows.next()? {
            Ok(Some(Strategy {
                id: row.get(0)?,
                name: row.get(1)?,
                code: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            }))
        } else {
            Ok(None)
        }
    }

    /// List all strategies (ordered by updated_at desc)
    pub fn list(&self) -> SqliteResult<Vec<Strategy>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, code, created_at, updated_at FROM strategies ORDER BY updated_at DESC"
        )?;
        
        let strategies = stmt.query_map([], |row| {
            Ok(Strategy {
                id: row.get(0)?,
                name: row.get(1)?,
                code: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        })?;
        
        strategies.collect()
    }

    /// Delete strategy by ID
    pub fn delete(&self, id: &str) -> SqliteResult<bool> {
        let conn = self.conn.lock().unwrap();
        let affected = conn.execute("DELETE FROM strategies WHERE id = ?1", params![id])?;
        Ok(affected > 0)
    }

    /// Search strategies by name
    pub fn search(&self, query: &str) -> SqliteResult<Vec<Strategy>> {
        let conn = self.conn.lock().unwrap();
        let mut stmt = conn.prepare(
            "SELECT id, name, code, created_at, updated_at FROM strategies 
             WHERE name LIKE ?1 ORDER BY updated_at DESC"
        )?;
        
        let pattern = format!("%{}%", query);
        let strategies = stmt.query_map(params![pattern], |row| {
            Ok(Strategy {
                id: row.get(0)?,
                name: row.get(1)?,
                code: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        })?;
        
        strategies.collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_crud_operations() {
        let storage = StrategyStorage::in_memory().unwrap();
        
        let strategy = Strategy {
            id: "test-1".to_string(),
            name: "SMA Crossover".to_string(),
            code: "strategy('Test')".to_string(),
            created_at: 1000,
            updated_at: 1000,
        };
        
        // Save
        storage.save(&strategy).unwrap();
        
        // Get
        let loaded = storage.get("test-1").unwrap().unwrap();
        assert_eq!(loaded.name, "SMA Crossover");
        
        // List
        let all = storage.list().unwrap();
        assert_eq!(all.len(), 1);
        
        // Delete
        assert!(storage.delete("test-1").unwrap());
        assert!(storage.get("test-1").unwrap().is_none());
    }

    #[test]
    fn test_search() {
        let storage = StrategyStorage::in_memory().unwrap();
        
        storage.save(&Strategy {
            id: "1".to_string(),
            name: "SMA Crossover".to_string(),
            code: "".to_string(),
            created_at: 1000,
            updated_at: 1000,
        }).unwrap();
        
        storage.save(&Strategy {
            id: "2".to_string(),
            name: "RSI Strategy".to_string(),
            code: "".to_string(),
            created_at: 1000,
            updated_at: 1000,
        }).unwrap();
        
        let results = storage.search("SMA").unwrap();
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].name, "SMA Crossover");
    }
}
