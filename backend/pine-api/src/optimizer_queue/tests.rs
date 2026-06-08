use super::*;
use crate::api_models::gpu::{GridOptimizeApiResponse, GridResultApi};
use crate::config::{AppConfig, DatabaseConfig};
use crate::db::Database;
use crate::repositories::{optimizer_repo::OptimizerRunRecord, user_repo::UserRepository};
use sqlx::Executor;
use tokio::time::{sleep, Duration, Instant};

async fn connect_test_database() -> Option<Database> {
    let config = DatabaseConfig::from_env();
    match Database::connect(&config).await {
        Ok(db) => Some(db),
        Err(error) => {
            eprintln!("Skipping DB-backed optimizer test: {error}");
            None
        }
    }
}

async fn create_test_user(database: &Database, label: &str) -> Uuid {
    let repo = UserRepository::new(database.pool().clone());
    let suffix = Uuid::new_v4();
    let email = format!("cuda-optimizer-{label}-{suffix}@example.test");
    let user = repo
        .create_user(
            &email,
            Some(&email),
            "test-password-hash",
            Some("CUDA Optimizer Test"),
        )
        .await
        .expect("test user should be created");
    user.id
}

async fn seed_test_ohlcv(
    database: &Database,
    symbol: &str,
    timeframe: &str,
    rows: &[(i64, f64, f64, f64, f64, f64)],
) {
    let symbol = crate::data::normalize_binance_symbol(symbol);
    let mut tx = database
        .pool()
        .begin()
        .await
        .expect("transaction should start");
    tx.execute(
        sqlx::query("DELETE FROM ohlcv WHERE symbol = $1 AND timeframe = $2")
            .bind(&symbol)
            .bind(timeframe),
    )
    .await
    .expect("test OHLCV rows should be cleared");
    for (time, open, high, low, close, volume) in rows {
        tx.execute(
            sqlx::query(
                r#"
                    INSERT INTO ohlcv (symbol, timeframe, time, open, high, low, close, volume)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT DO NOTHING
                    "#,
            )
            .bind(&symbol)
            .bind(timeframe)
            .bind(*time)
            .bind(*open)
            .bind(*high)
            .bind(*low)
            .bind(*close)
            .bind(*volume),
        )
        .await
        .expect("test OHLCV row should insert");
    }
    tx.commit().await.expect("transaction should commit");
}

async fn poll_run_status(
    repo: &OptimizerRepository,
    user_id: Uuid,
    run_id: Uuid,
    timeout: Duration,
) -> OptimizerRunRecord {
    let deadline = Instant::now() + timeout;
    loop {
        let run = repo
            .get_run(user_id, run_id)
            .await
            .expect("optimizer run should load")
            .expect("optimizer run should exist");
        match run.status.as_str() {
            "completed" | "failed" | "canceled" => return run,
            _ => {
                assert!(
                    Instant::now() < deadline,
                    "optimizer run did not finish before timeout"
                );
                sleep(Duration::from_millis(50)).await;
            }
        }
    }
}

#[tokio::test]
async fn test_load_resume_state_from_database_checkpoint() {
    let Some(database) = connect_test_database().await else {
        return;
    };
    let repo = OptimizerRepository::new(database.pool().clone());
    let user_id = create_test_user(&database, "resume").await;
    let request = serde_json::json!({
        "code": "strategy('queue-test')",
        "symbols": ["BTCUSD"],
        "timeframes": ["1h"],
        "top_k": 10,
        "sort_by": "return",
        "execution_mode": "gpu_full_parity",
    });
    let record = repo
        .create_run(
            user_id,
            Some("queue checkpoint test"),
            "manual",
            None,
            &request,
            Some(128),
        )
        .await
        .expect("optimizer run should be created");
    let checkpoint = GridOptimizeCheckpoint::new(
        64,
        128,
        vec![GridResultApi {
            symbol: "BTCUSD".to_string(),
            timeframe: "1h".to_string(),
            inputs: serde_json::json!({"fast": 5}),
            net_profit: 120.0,
            total_return_pct: 12.0,
            num_trades: 4,
            win_rate: 0.75,
            max_drawdown_pct: 5.0,
            sharpe_ratio: 1.6,
            profit_factor: 1.8,
        }],
    );
    let checkpoint_json = serde_json::to_value(&checkpoint).expect("checkpoint should serialize");
    repo.update_checkpoint(record.id, &checkpoint_json, 64, Some(128))
        .await
        .expect("checkpoint should persist");

    let resume = load_resume_state(&repo, user_id, record.id, Some(128))
        .await
        .expect("resume state should load from DB");
    assert_eq!(resume.processed, 64);
    assert_eq!(resume.total, 128);
    assert_eq!(resume.partial_results.len(), 1);
    assert_eq!(resume.partial_results[0].symbol, "BTCUSD");
}

#[tokio::test]
async fn test_load_resume_state_rejects_mismatched_total() {
    let Some(database) = connect_test_database().await else {
        return;
    };
    let repo = OptimizerRepository::new(database.pool().clone());
    let user_id = create_test_user(&database, "mismatch").await;
    let request = serde_json::json!({
        "code": "strategy('queue-test-mismatch')",
        "symbols": ["ETHUSD"],
        "timeframes": ["4h"],
        "top_k": 10,
        "sort_by": "return",
        "execution_mode": "gpu_full_parity",
    });
    let record = repo
        .create_run(
            user_id,
            Some("queue mismatch test"),
            "manual",
            None,
            &request,
            Some(64),
        )
        .await
        .expect("optimizer run should be created");
    let checkpoint = GridOptimizeCheckpoint::new(32, 64, Vec::new());
    let checkpoint_json = serde_json::to_value(&checkpoint).expect("checkpoint should serialize");
    repo.update_checkpoint(record.id, &checkpoint_json, 32, Some(64))
        .await
        .expect("checkpoint should persist");

    let resume = load_resume_state(&repo, user_id, record.id, Some(128)).await;
    assert!(resume.is_none());
}

#[tokio::test(flavor = "multi_thread")]
async fn test_optimizer_queue_completes_db_backed_run_end_to_end() {
    let Some(database) = connect_test_database().await else {
        return;
    };
    std::env::set_var(runtime_safety::ALLOW_INLINE_OPTIMIZER_ENV, "1");

    let mut config = AppConfig::default();
    config.database = DatabaseConfig::from_env();
    config.cache.cleanup_interval_secs = 0;
    config.cache.exchange_info_ttl_secs = 0;
    config.cache.ohlcv_ttl_secs = 0;
    config.cache.ticks_ttl_secs = 0;
    config.partition.maintenance_interval_secs = 0;

    let state = AppState::new(&config)
        .await
        .expect("app state should initialize for optimizer queue test");
    let user_id = create_test_user(&database, "queue-e2e").await;
    let repo = OptimizerRepository::new(database.pool().clone());

    let symbol = format!("QUEUEBTC{}", Uuid::new_v4().simple());
    let timeframe = "1h";
    seed_test_ohlcv(
        &database,
        &symbol,
        timeframe,
        &[
            (1_700_000_000_000, 10.0, 10.0, 10.0, 10.0, 1.0),
            (1_700_003_600_000, 11.0, 11.0, 11.0, 11.0, 1.0),
            (1_700_007_200_000, 12.0, 12.0, 12.0, 12.0, 1.0),
            (1_700_010_800_000, 9.0, 9.0, 9.0, 9.0, 1.0),
        ],
    )
    .await;

    let visible_rows: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM ohlcv WHERE symbol = $1 AND timeframe = $2 AND time >= $3 AND time <= $4",
        )
        .bind(crate::data::normalize_binance_symbol(&symbol))
        .bind(timeframe)
        .bind(1_700_000_000_000i64)
        .bind(1_700_010_800_000i64)
        .fetch_one(state.db().pool())
        .await
        .expect("seeded OHLCV rows should be visible through AppState DB pool");
    assert_eq!(visible_rows, 4);

    let fetched = state
        .data_provider()
        .get_ohlcv(
            &symbol,
            timeframe,
            Some(1_700_000_000_000),
            Some(1_700_010_800_000),
            Some(1000),
        )
        .await
        .expect("seeded OHLCV should be visible through AppState data provider");
    assert_eq!(fetched.len(), 4);

    let request: GridOptimizeApiRequest = serde_json::from_value(serde_json::json!({
        "code": r#"
                strategy("queue-e2e")
                fast = input.int(1, "Fast", minval = 1, maxval = 2, step = 1)
                if bar_index == 0
                    strategy.entry("L", strategy.long)
                if bar_index == fast
                    strategy.close("L")
            "#,
        "symbols": [symbol.clone()],
        "timeframes": [timeframe],
        "range": {
            "from": 1_700_000_000_000i64,
            "to": 1_700_010_800_000i64
        },
        "param_overrides": {},
        "top_k": 5,
        "sort_by": "return",
        "execution_mode": "cpu"
    }))
    .expect("optimizer request should deserialize");
    let request_json = serde_json::to_value(&request).expect("request should serialize");
    let record = repo
        .create_run(
            user_id,
            Some("queue e2e"),
            "manual",
            None,
            &request_json,
            None,
        )
        .await
        .expect("optimizer run should be created");

    state
        .optimizer_queue()
        .enqueue(record.id, user_id, request)
        .await
        .expect("optimizer job should enqueue");

    let run = poll_run_status(&repo, user_id, record.id, Duration::from_secs(10)).await;
    assert_eq!(run.status, "completed");
    assert_eq!(run.total_configs, Some(2));
    assert_eq!(run.processed_configs, Some(2));
    assert_eq!(run.progress, Some(1.0));
    let result = run
        .result
        .expect("completed run should have result payload");
    let response: GridOptimizeApiResponse =
        serde_json::from_value(result).expect("result payload should deserialize");
    assert_eq!(response.total_configs, 2);
    assert_eq!(response.results.len(), 2);
    assert!(response.execution_time_ms <= 10_000);
    assert!(response.results.iter().all(|item| item.symbol == symbol));
    assert!(response
        .results
        .iter()
        .all(|item| item.timeframe == timeframe));
}
