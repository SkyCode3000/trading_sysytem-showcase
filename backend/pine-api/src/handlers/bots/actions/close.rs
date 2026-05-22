use super::*;

mod paper;
mod persistence;
mod running;

pub(super) async fn close_bot_position_for_owner(
    state: &AppState,
    owner_id: Uuid,
    bot_id: Uuid,
) -> errors::HandlerResult<BotPositionActionResponse> {
    let repo = BotRepository::new(state.db().pool().clone());
    let bot = repo
        .get(bot_id)
        .await
        .map_err(errors::internal)?
        .ok_or_else(errors::bot_not_found)?;
    if bot.owner_id != owner_id {
        return Err(errors::forbidden());
    }

    if state.bot_manager().can_accept_commands(bot_id).await {
        return running::close_running_position(state, bot_id).await;
    }
    if state.bot_manager().is_running(bot_id).await {
        return Err(errors::running_bot_commands_unavailable());
    }

    paper::close_paper_position(state, &repo, owner_id, bot_id, bot).await
}
