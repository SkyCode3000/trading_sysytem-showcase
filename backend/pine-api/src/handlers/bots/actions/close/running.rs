use super::*;

pub(super) async fn close_running_position(
    state: &AppState,
    bot_id: Uuid,
) -> errors::HandlerResult<BotPositionActionResponse> {
    let action = state
        .bot_manager()
        .close_position(bot_id)
        .await
        .map_err(errors::bad_request)?;

    Ok(BotPositionActionResponse {
        order: responses::order_response_with_order_id(&action.order),
        fills: action
            .fills
            .into_iter()
            .map(responses::fill_response)
            .collect(),
    })
}
