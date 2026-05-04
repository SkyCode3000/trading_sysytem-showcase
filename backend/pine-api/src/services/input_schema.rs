use std::collections::HashMap;

use pine_ir::{
    instruction::{BuiltinFunc, ConstValue, Instruction},
    program::{InputParam, InputType},
    IrProgram,
};

fn instruction_dest(instr: &Instruction) -> Option<u16> {
    match instr {
        Instruction::LoadOhlcv { dest, .. }
        | Instruction::LoadConst { dest, .. }
        | Instruction::Load { dest, .. }
        | Instruction::Move { dest, .. }
        | Instruction::Idx { dest, .. }
        | Instruction::IdxConst { dest, .. }
        | Instruction::Add { dest, .. }
        | Instruction::Sub { dest, .. }
        | Instruction::Mul { dest, .. }
        | Instruction::Div { dest, .. }
        | Instruction::Mod { dest, .. }
        | Instruction::Pow { dest, .. }
        | Instruction::Neg { dest, .. }
        | Instruction::Eq { dest, .. }
        | Instruction::Ne { dest, .. }
        | Instruction::Lt { dest, .. }
        | Instruction::Le { dest, .. }
        | Instruction::Gt { dest, .. }
        | Instruction::Ge { dest, .. }
        | Instruction::And { dest, .. }
        | Instruction::Or { dest, .. }
        | Instruction::Not { dest, .. }
        | Instruction::CallBuiltin { dest, .. }
        | Instruction::CallUser { dest, .. }
        | Instruction::IsNa { dest, .. }
        | Instruction::Nz { dest, .. } => Some(*dest),
        _ => None,
    }
}

fn input_kind_from_builtin(func: BuiltinFunc) -> Option<&'static str> {
    match func {
        BuiltinFunc::InputInt => Some("int"),
        BuiltinFunc::InputFloat => Some("float"),
        BuiltinFunc::InputBool => Some("bool"),
        BuiltinFunc::InputString => Some("string"),
        BuiltinFunc::InputColor => Some("color"),
        BuiltinFunc::InputSource => Some("source"),
        BuiltinFunc::InputTimeframe => Some("timeframe"),
        BuiltinFunc::InputSymbol => Some("symbol"),
        BuiltinFunc::InputTime => Some("time"),
        BuiltinFunc::InputSession => Some("session"),
        BuiltinFunc::InputPrice => Some("price"),
        BuiltinFunc::InputTextArea => Some("text_area"),
        BuiltinFunc::InputEnum => Some("enum"),
        _ => None,
    }
}

fn default_input_kind(param_type: InputType) -> &'static str {
    match param_type {
        InputType::Int => "int",
        InputType::Float => "float",
        InputType::Bool => "bool",
        InputType::String => "string",
        InputType::Enum => "enum",
        InputType::Color => "color",
        InputType::Source => "source",
        InputType::Session => "session",
        InputType::Time => "time",
    }
}

pub(crate) fn infer_program_input_kinds(program: &IrProgram) -> HashMap<String, &'static str> {
    let mut reg_to_input_id: HashMap<u16, String> = HashMap::new();
    let mut kinds: HashMap<String, &'static str> = HashMap::new();

    for instruction in &program.instructions {
        match &instruction.instr {
            Instruction::LoadConst {
                dest,
                value: ConstValue::String(value),
            } if value.starts_with("input_") => {
                reg_to_input_id.insert(*dest, value.clone());
            }
            Instruction::LoadConst { dest, .. } => {
                reg_to_input_id.remove(dest);
            }
            Instruction::CallBuiltin { func, args, .. } => {
                if let Some(kind) = input_kind_from_builtin(*func) {
                    if let Some(input_id_reg) = args.first() {
                        if let Some(input_id) = reg_to_input_id.get(input_id_reg) {
                            kinds.entry(input_id.clone()).or_insert(kind);
                        }
                    }
                }

                if let Some(dest) = instruction_dest(&instruction.instr) {
                    reg_to_input_id.remove(&dest);
                }
            }
            other => {
                if let Some(dest) = instruction_dest(other) {
                    reg_to_input_id.remove(&dest);
                }
            }
        }
    }

    kinds
}

pub(crate) fn resolved_input_kind(
    input: &InputParam,
    inferred_kinds: &HashMap<String, &'static str>,
) -> &'static str {
    inferred_kinds
        .get(&input.id)
        .copied()
        .unwrap_or_else(|| default_input_kind(input.param_type))
}

#[cfg(test)]
mod tests {
    use super::*;
    use pine_ir::program::InputParam;
    use pine_ir::program::PineVersion;

    fn make_input(id: &str, param_type: InputType) -> InputParam {
        InputParam {
            id: id.to_string(),
            title: id.to_string(),
            param_type,
            default_value: serde_json::Value::Null,
            min: None,
            max: None,
            step: None,
            options: None,
            tooltip: None,
            inline: None,
            group: None,
            display: None,
            confirm: None,
            active: None,
        }
    }

    #[test]
    fn infer_program_input_kinds_tracks_specialized_string_inputs() {
        let mut program = IrProgram::new(PineVersion::V5);
        program.inputs = vec![
            make_input("input_0", InputType::String),
            make_input("input_1", InputType::String),
            make_input("input_2", InputType::String),
        ];
        program.instructions = vec![
            Instruction::LoadConst {
                dest: 1,
                value: ConstValue::String("input_0".to_string()),
            }
            .into(),
            Instruction::CallBuiltin {
                dest: 2,
                func: BuiltinFunc::InputTimeframe,
                args: vec![1],
            }
            .into(),
            Instruction::LoadConst {
                dest: 3,
                value: ConstValue::String("input_1".to_string()),
            }
            .into(),
            Instruction::CallBuiltin {
                dest: 4,
                func: BuiltinFunc::InputSymbol,
                args: vec![3],
            }
            .into(),
            Instruction::LoadConst {
                dest: 5,
                value: ConstValue::String("input_2".to_string()),
            }
            .into(),
            Instruction::CallBuiltin {
                dest: 6,
                func: BuiltinFunc::InputTextArea,
                args: vec![5],
            }
            .into(),
        ];

        let inferred = infer_program_input_kinds(&program);

        assert_eq!(inferred.get("input_0"), Some(&"timeframe"));
        assert_eq!(inferred.get("input_1"), Some(&"symbol"));
        assert_eq!(inferred.get("input_2"), Some(&"text_area"));
    }

    #[test]
    fn resolved_input_kind_falls_back_to_param_type_when_no_builtin_match_exists() {
        let input = make_input("input_7", InputType::String);
        let inferred = HashMap::new();

        assert_eq!(resolved_input_kind(&input, &inferred), "string");
    }
}
