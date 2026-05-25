//! Chart render endpoint

use axum::{
    extract::State,
    http::{HeaderMap, HeaderValue, StatusCode},
    response::IntoResponse,
    Json,
};

use super::common::{error_response, ErrorResponse};
pub use crate::services::chart_render::{
    render_chart_to_bytes, render_chart_to_file, RenderChartRequest,
};
use crate::state::AppState;

pub async fn render_chart(
    State(_state): State<AppState>,
    Json(req): Json<RenderChartRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<ErrorResponse>)> {
    let bytes = render_chart_to_bytes(&req).await.map_err(error_response)?;

    let mut headers = HeaderMap::new();
    headers.insert(
        axum::http::header::CONTENT_TYPE,
        HeaderValue::from_static("image/png"),
    );

    Ok((headers, bytes))
}
