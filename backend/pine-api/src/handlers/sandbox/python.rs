use super::shared::*;
use super::*;

#[derive(Deserialize)]
pub struct RunPythonRequest {
    pub code: String,
    #[serde(default = "default_timeout")]
    pub timeout_secs: u64,
}

fn default_timeout() -> u64 {
    DEFAULT_TIMEOUT_SECS
}

#[derive(Serialize)]
pub struct RunPythonResponse {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub images: Vec<String>,
    pub tables: Vec<TableData>,
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct TableData {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<serde_json::Value>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
}

const PYTHON_PREAMBLE: &str = r#"
import sys, os, json, io, base64

_sandbox_dir = os.environ.get('_SANDBOX_DIR', '.')
_sandbox_figures = []
_sandbox_tables = []

try:
    import pandas as _pd
    _orig_dataframe_to_markdown = getattr(_pd.DataFrame, 'to_markdown', None)
    def _sandbox_dataframe_to_markdown(self, *args, **kwargs):
        if _orig_dataframe_to_markdown is not None:
            try:
                return _orig_dataframe_to_markdown(self, *args, **kwargs)
            except ImportError as exc:
                if 'tabulate' not in str(exc).lower():
                    raise
        index = kwargs.get('index', True)
        return self.to_string(index=index)
    _pd.DataFrame.to_markdown = _sandbox_dataframe_to_markdown
except Exception:
    pass

# Setup matplotlib with dark theme
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import matplotlib.ticker as mticker
    _THEME_BG      = '#131722'
    _THEME_SURFACE = '#1e2130'
    _THEME_FG      = '#d1d4dc'
    _THEME_MUTED   = '#787b86'
    _THEME_BORDER  = '#2a2e39'
    _THEME_PRIMARY = '#2962ff'
    _THEME_GREEN   = '#26a69a'
    _THEME_RED     = '#ef5350'
    _THEME_AMBER   = '#ff9800'
    _THEME_BLUE    = '#42a5f5'
    plt.rcParams.update({
        'figure.facecolor': _THEME_BG,
        'axes.facecolor': _THEME_SURFACE,
        'axes.edgecolor': _THEME_BORDER,
        'axes.labelcolor': _THEME_FG,
        'axes.titlecolor': _THEME_FG,
        'xtick.color': _THEME_MUTED,
        'ytick.color': _THEME_MUTED,
        'xtick.labelcolor': _THEME_MUTED,
        'ytick.labelcolor': _THEME_MUTED,
        'grid.color': _THEME_BORDER,
        'grid.alpha': 0.4,
        'text.color': _THEME_FG,
        'legend.facecolor': _THEME_SURFACE,
        'legend.edgecolor': _THEME_BORDER,
        'legend.labelcolor': _THEME_FG,
        'figure.edgecolor': _THEME_BG,
        'savefig.facecolor': _THEME_BG,
        'savefig.edgecolor': _THEME_BG,
        'axes.prop_cycle': matplotlib.cycler(color=[_THEME_PRIMARY, _THEME_GREEN, _THEME_BLUE, _THEME_AMBER, _THEME_RED, '#a78bfa', '#f472b6', '#fb923c']),
        'axes.spines.top': False,
        'axes.spines.right': False,
    })
except ImportError:
    pass

# Patch matplotlib to save figures instead of showing
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    _orig_show = plt.show
    _fig_counter = [0]
    def _sandbox_show(*a, **kw):
        for num in plt.get_fignums():
            path = os.path.join(_sandbox_dir, f'fig_{_fig_counter[0]}.png')
            fig = plt.figure(num)
            plt.figure(num).savefig(path, dpi=120, bbox_inches='tight',
                                     facecolor=fig.get_facecolor(), edgecolor='none')
            _sandbox_figures.append(path)
            _fig_counter[0] += 1
        plt.close('all')
    plt.show = _sandbox_show
except ImportError:
    pass

def display(obj, title=None):
    """Display a DataFrame, dict, or list of dicts as a table."""
    try:
        import pandas as pd
        if isinstance(obj, pd.DataFrame):
            headers = list(obj.columns)
            rows = []
            for _, row in obj.iterrows():
                rows.append([None if pd.isna(v) else v for v in row.tolist()])
            _sandbox_tables.append({'headers': headers, 'rows': rows, 'title': title})
            return
        if isinstance(obj, pd.Series):
            df = obj.to_frame()
            display(df, title)
            return
    except ImportError:
        pass
    if isinstance(obj, dict):
        _sandbox_tables.append({
            'headers': list(obj.keys()),
            'rows': [list(obj.values())],
            'title': title,
        })
    elif isinstance(obj, list) and len(obj) > 0 and isinstance(obj[0], dict):
        headers = list(obj[0].keys())
        rows = [[item.get(h) for h in headers] for item in obj]
        _sandbox_tables.append({'headers': headers, 'rows': rows, 'title': title})
    print(obj)

# в”Ђв”Ђв”Ђв”Ђ user code в”Ђв”Ђв”Ђв”Ђ
"#;

const PYTHON_EPILOGUE: &str = r#"
# в”Ђв”Ђв”Ђв”Ђ sandbox epilogue в”Ђв”Ђв”Ђв”Ђ
import json as _json, base64 as _b64
_meta = {'figures': [], 'tables': _sandbox_tables}
for _p in _sandbox_figures:
    try:
        with open(_p, 'rb') as _f:
            _meta['figures'].append(_b64.b64encode(_f.read()).decode())
    except Exception:
        pass
print('\n__SANDBOX_META__' + _json.dumps(_meta))
"#;

pub async fn execute_python(code: &str, timeout_secs: u64) -> RunPythonResponse {
    let timeout = timeout_secs.min(MAX_TIMEOUT_SECS);
    let run_id = uuid::Uuid::new_v4().to_string();
    let sandbox_dir = std::env::temp_dir().join("pine_sandbox").join(&run_id);
    if tokio::fs::create_dir_all(&sandbox_dir).await.is_err() {
        return RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some("Failed to create sandbox dir".into()),
        };
    }
    let full_code = format!("{}\n{}\n{}", PYTHON_PREAMBLE, code, PYTHON_EPILOGUE);
    let script_path = sandbox_dir.join("script.py");
    if tokio::fs::write(&script_path, &full_code).await.is_err() {
        return RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some("Failed to write script".into()),
        };
    }
    let python_cmd = find_python().await;
    let result = tokio::time::timeout(
        std::time::Duration::from_secs(timeout),
        Command::new(&python_cmd)
            .arg(&script_path)
            .env("_SANDBOX_DIR", sandbox_dir.to_str().unwrap_or("."))
            .env("PYTHONIOENCODING", "utf-8")
            .output(),
    )
    .await;
    let cleanup_dir = sandbox_dir.clone();
    tokio::spawn(async move {
        let _ = tokio::fs::remove_dir_all(cleanup_dir).await;
    });
    match result {
        Ok(Ok(output)) => {
            let raw_stdout = String::from_utf8_lossy(&output.stdout);
            let stderr = String::from_utf8_lossy(&output.stderr);
            let (stdout, images, tables) = parse_sandbox_output(&raw_stdout);
            RunPythonResponse {
                stdout: truncate_str(&stdout, MAX_OUTPUT_BYTES),
                stderr: truncate_str(&stderr.to_string(), MAX_OUTPUT_BYTES),
                exit_code: output.status.code(),
                images,
                tables,
                error: None,
            }
        }
        Ok(Err(e)) => RunPythonResponse {
            stdout: String::new(),
            stderr: String::new(),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some(format!("Failed to execute Python: {e}")),
        },
        Err(_) => RunPythonResponse {
            stdout: String::new(),
            stderr: format!("Timed out after {timeout}s"),
            exit_code: None,
            images: vec![],
            tables: vec![],
            error: Some(format!("Execution timed out after {timeout}s")),
        },
    }
}

pub async fn run_python(
    State(_state): State<AppState>,
    _auth: AuthUser,
    Json(req): Json<RunPythonRequest>,
) -> Result<Json<RunPythonResponse>, (StatusCode, Json<ErrorResponse>)> {
    Ok(Json(execute_python(&req.code, req.timeout_secs).await))
}

fn parse_sandbox_output(raw: &str) -> (String, Vec<String>, Vec<TableData>) {
    let marker = "__SANDBOX_META__";
    if let Some(pos) = raw.rfind(marker) {
        let stdout = raw[..pos].trim_end().to_string();
        let meta_json = &raw[pos + marker.len()..];
        if let Ok(meta) = serde_json::from_str::<serde_json::Value>(meta_json) {
            let images = meta
                .get("figures")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|v| v.as_str().map(String::from))
                        .collect()
                })
                .unwrap_or_default();

            let tables: Vec<TableData> = meta
                .get("tables")
                .and_then(|v| serde_json::from_value(v.clone()).ok())
                .unwrap_or_default();

            return (stdout, images, tables);
        }
        (stdout, vec![], vec![])
    } else {
        (raw.to_string(), vec![], vec![])
    }
}

async fn find_python() -> String {
    // Try common Python executables
    for cmd in ["python", "python3", "py"] {
        if let Ok(output) = Command::new(cmd).arg("--version").output().await {
            if output.status.success() {
                return cmd.to_string();
            }
        }
    }
    "python".to_string()
}

// в”Ђв”Ђв”Ђ Web fetch в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
