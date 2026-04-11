export interface TradingViewSearchItem {
  external_id: string
  uuid?: string | null
  name: string
  author_username?: string | null
  description?: string | null
  detail_url: string
  chart_url?: string | null
  preview_image_url?: string | null
  script_type?: string | null
  script_access?: string | null
  script_id_part?: string | null
  version?: string | null
  likes_count?: number | null
  comments_count?: number | null
  views_count?: number | null
  source_created_at?: number | null
  source_updated_at?: number | null
  raw_search_item: Record<string, unknown>
}

export interface TradingViewSearchResponse {
  search_url: string
  pages_scanned: number
  query?: string | null
  script_type: string
  total_results: number
  total_available_results?: number | null
  total_available_pages?: number | null
  items: TradingViewSearchItem[]
}
