pub(super) const UPSERT_IGNORED_ATTEMPT_SQL: &str = r#"
    INSERT INTO tradingview_ignored_attempts (
        user_id,
        provider,
        external_id,
        remote_name,
        detail_url,
        script_type,
        author_username,
        status_code,
        reason,
        last_session_id,
        last_cycle_index,
        last_feed_script_type,
        last_sort,
        last_page,
        occurrence_count,
        first_seen_at,
        last_seen_at,
        created_at,
        updated_at
    )
    VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        $11, $12, $13, $14, 1, now(), now(), now(), now()
    )
    ON CONFLICT (user_id, provider, external_id) DO UPDATE SET
        remote_name = EXCLUDED.remote_name,
        detail_url = EXCLUDED.detail_url,
        script_type = EXCLUDED.script_type,
        author_username = EXCLUDED.author_username,
        status_code = EXCLUDED.status_code,
        reason = EXCLUDED.reason,
        last_session_id = EXCLUDED.last_session_id,
        last_cycle_index = EXCLUDED.last_cycle_index,
        last_feed_script_type = EXCLUDED.last_feed_script_type,
        last_sort = EXCLUDED.last_sort,
        last_page = EXCLUDED.last_page,
        occurrence_count = tradingview_ignored_attempts.occurrence_count + 1,
        last_seen_at = now(),
        updated_at = now()
"#;

pub(super) const LIST_IGNORED_ATTEMPTS_SQL: &str = r#"
    SELECT
        user_id,
        provider,
        external_id,
        remote_name,
        detail_url,
        script_type,
        author_username,
        status_code,
        reason,
        last_session_id,
        last_cycle_index,
        last_feed_script_type,
        last_sort,
        last_page,
        occurrence_count,
        first_seen_at,
        last_seen_at,
        created_at,
        updated_at
    FROM tradingview_ignored_attempts
    WHERE user_id = $1
      AND provider = $2
    ORDER BY last_seen_at DESC, remote_name ASC
"#;

pub(super) const LIST_UPDATED_IGNORED_ATTEMPTS_SQL: &str = r#"
    SELECT
        user_id,
        provider,
        external_id,
        remote_name,
        detail_url,
        script_type,
        author_username,
        status_code,
        reason,
        last_session_id,
        last_cycle_index,
        last_feed_script_type,
        last_sort,
        last_page,
        occurrence_count,
        first_seen_at,
        last_seen_at,
        created_at,
        updated_at
    FROM tradingview_ignored_attempts
    WHERE user_id = $1
      AND provider = $2
      AND updated_at > $3
    ORDER BY last_seen_at DESC, remote_name ASC
"#;

pub(super) const GET_IGNORED_ATTEMPT_SQL: &str = r#"
    SELECT
        user_id,
        provider,
        external_id,
        remote_name,
        detail_url,
        script_type,
        author_username,
        status_code,
        reason,
        last_session_id,
        last_cycle_index,
        last_feed_script_type,
        last_sort,
        last_page,
        occurrence_count,
        first_seen_at,
        last_seen_at,
        created_at,
        updated_at
    FROM tradingview_ignored_attempts
    WHERE user_id = $1
      AND provider = $2
      AND external_id = $3
    LIMIT 1
"#;
