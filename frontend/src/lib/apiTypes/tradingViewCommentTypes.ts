export interface TradingViewStoredComment {
  strategy_id: string
  provider: string
  comment_id: number
  parent_comment_id?: number | null
  root_comment_id: number
  depth: number
  body_text: string
  source_created_at: number
  editable_until?: number | null
  likes_count?: number | null
  user_vote?: number | null
  author_external_id?: number | null
  author_username?: string | null
  author_avatar_url?: string | null
  is_hidden: boolean
  platform?: string | null
  platform_link_url?: string | null
  platform_link_text?: string | null
  sort_index: number
}

export interface TradingViewCommentsResponse {
  strategy_id: string
  total_comments: number
  items: TradingViewStoredComment[]
}
