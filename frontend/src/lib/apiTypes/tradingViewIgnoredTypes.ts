export interface TradingViewIgnoredAttempt {
  provider: string
  external_id: string
  remote_name: string
  detail_url: string
  script_type?: string | null
  author_username?: string | null
  status_code?: number | null
  reason: string
  last_session_id?: string | null
  last_cycle_index?: number | null
  last_feed_script_type?: string | null
  last_sort?: string | null
  last_page?: number | null
  occurrence_count: number
  first_seen_at: number
  last_seen_at: number
  created_at: number
  updated_at: number
}

export interface TradingViewIgnoredAttemptUpsertEvent {
  item: TradingViewIgnoredAttempt
}

export interface TradingViewIgnoredAttemptsResponse {
  items: TradingViewIgnoredAttempt[]
}
