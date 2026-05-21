use super::*;

mod cancel;
mod close;
mod errors;
mod modify;
mod responses;

pub async fn cancel_bot_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((id, order_id)): Path<(String, String)>,
) -> Result<Json<BotOrderResponse>, (StatusCode, Json<ErrorResponse>)> {
    let bot_id = parse_bot_id(&id)?;
    let response = cancel::cancel_bot_order_for_owner(&state, auth.id, bot_id, order_id).await?;
    Ok(Json(response))
}

pub async fn modify_bot_order(
    State(state): State<AppState>,
    auth: AuthUser,
    Path((id, order_id)): Path<(String, String)>,
    Json(req): Json<ModifyBotOrderRequest>,
) -> Result<Json<BotOrderResponse>, (StatusCode, Json<ErrorResponse>)> {
    let bot_id = parse_bot_id(&id)?;
    let response =
        modify::modify_bot_order_for_owner(&state, auth.id, bot_id, order_id, req).await?;
    Ok(Json(response))
}

pub async fn close_bot_position(
    State(state): State<AppState>,
    auth: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<BotPositionActionResponse>, (StatusCode, Json<ErrorResponse>)> {
    let bot_id = parse_bot_id(&id)?;
    let response = close::close_bot_position_for_owner(&state, auth.id, bot_id).await?;
    Ok(Json(response))
}

fn parse_bot_id(id: &str) -> errors::HandlerResult<Uuid> {
    Uuid::parse_str(id).map_err(|_| errors::invalid_bot_id())
}
