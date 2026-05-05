pub(super) fn is_frontend_tool(name: &str) -> bool {
    matches!(
        name,
        "set_code"
            | "set_code_patch"
            | "run_backtest"
            | "get_current_code"
            | "get_backtest_results"
            | "get_trades"
            | "create_plan"
            | "update_plan"
    )
}
