use super::*;

pub(crate) struct BacktestProgramMetadata {
    pub(crate) pine_version: String,
    pub(crate) ir_version: String,
    pub(crate) builtins_version: String,
}

impl BacktestProgramMetadata {
    pub(crate) fn from_program(program: &IrProgram) -> Self {
        Self {
            pine_version: format!("{:?}", program.pine_version),
            ir_version: program.ir_version.clone(),
            builtins_version: program.builtins_version.clone(),
        }
    }
}

pub(crate) fn selected_or_default<T: Default>(include: bool, value: T) -> T {
    if include {
        value
    } else {
        T::default()
    }
}
