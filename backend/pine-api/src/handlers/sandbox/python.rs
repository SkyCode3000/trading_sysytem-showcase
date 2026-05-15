use super::shared::*;
use super::*;

#[derive(Deserialize)]
pub struct RunPythonRequest {
    pub code: String,
    #[serde(default = "default_timeout")]
    pub timeout_secs: u64,
    #[serde(default)]
    pub theme_id: Option<String>,
}

fn default_timeout() -> u64 {
    DEFAULT_TIMEOUT_SECS
}

fn resolve_sandbox_theme_id(theme_id: Option<&str>) -> &'static str {
    match theme_id.unwrap_or("dark-pro") {
        "light-pro" => "light-pro",
        "contrast" => "contrast",
        _ => "dark-pro",
    }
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

# Setup matplotlib with an app-aware presentation theme
try:
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    import matplotlib.ticker as mticker
    _PINE_APP_THEME = os.environ.get('_PINE_APP_THEME', 'dark-pro')
    _CHART_THEMES = {
        'dark-pro': {
            'bg': '#0f121a',
            'surface': '#151a25',
            'fg': '#e5e7eb',
            'muted': '#8b95a7',
            'border': '#293241',
            'grid_alpha': 0.32,
        },
        'light-pro': {
            'bg': '#ffffff',
            'surface': '#f8fafc',
            'fg': '#111827',
            'muted': '#64748b',
            'border': '#d7dde6',
            'grid_alpha': 0.48,
        },
        'contrast': {
            'bg': '#050509',
            'surface': '#0b0b12',
            'fg': '#f8fafc',
            'muted': '#a1a1aa',
            'border': '#3f3f46',
            'grid_alpha': 0.55,
        },
    }
    _CHART_PALETTE_SETS = {
        'aurora': ['#244C9A', '#1E6CA6', '#168A9F', '#1BA184', '#55B96E', '#A4D64B', '#F2D24E'],
        'ember': ['#2A2175', '#5A189A', '#8A1C9A', '#BC3179', '#E35E56', '#F9933B', '#FFD166'],
        'reef': ['#145C78', '#087F8C', '#0EAD98', '#5FCB8E', '#F6C85F', '#F28E2B', '#D95F59'],
        'berry': ['#30307E', '#5842A3', '#8751B8', '#B5459C', '#D6507E', '#EF746F', '#F7B267'],
        'copper': ['#293241', '#3D5A80', '#5E7796', '#B36A5E', '#D98A48', '#EFB458', '#F6D365'],
        'signal': ['#1F3B73', '#335C9E', '#3587A4', '#2AA876', '#7BC950', '#F2C14E', '#F78154'],
        'volatility': ['#2F4B7C', '#1F77A8', '#13A6A1', '#48B978', '#B7D94C', '#F2C94C', '#F2994A', '#C44569'],
        'profit': ['#175F66', '#12817A', '#1AA179', '#44BF77', '#91D463'],
        'risk': ['#FFD166', '#F9A03F', '#E76F51', '#C44569', '#8A1C7C'],
    }
    _CHART_DATA_PALETTE = list(_CHART_PALETTE_SETS['aurora'])
    _CHART_VERTICAL_PALETTE = list(_CHART_PALETTE_SETS['ember'])
    _CHART_POSITIVE_PALETTE = list(_CHART_PALETTE_SETS['profit'])
    _CHART_NEGATIVE_PALETTE = list(_CHART_PALETTE_SETS['risk'])
    _CHART_NEUTRAL_BAR = '#6B7C93'
    _CHART_HORIZONTAL_PALETTE_ORDER = ['volatility', 'aurora', 'reef', 'signal', 'ember', 'berry']
    _CHART_VERTICAL_PALETTE_ORDER = ['volatility', 'ember', 'berry', 'copper', 'signal', 'aurora']
    _SANDBOX_GRADIENT_BAR_LIMIT = 120
    _theme = _CHART_THEMES.get(_PINE_APP_THEME, _CHART_THEMES['dark-pro'])
    _THEME_BG      = _theme['bg']
    _THEME_SURFACE = _theme['surface']
    _THEME_FG      = _theme['fg']
    _THEME_MUTED   = _theme['muted']
    _THEME_BORDER  = _theme['border']
    _CHART_PALETTE = list(_CHART_DATA_PALETTE)
    _THEME_PRIMARY = _CHART_PALETTE[0]
    _THEME_GREEN   = _CHART_PALETTE[1]
    _THEME_RED     = _CHART_PALETTE[3]
    _THEME_AMBER   = _CHART_PALETTE[2]
    _THEME_BLUE    = _CHART_PALETTE[0]
    plt.rcParams.update({
        'figure.figsize': (8.8, 4.9),
        'figure.dpi': 120,
        'figure.facecolor': _THEME_BG,
        'axes.facecolor': _THEME_SURFACE,
        'axes.edgecolor': _THEME_BORDER,
        'axes.labelcolor': _THEME_FG,
        'axes.titlecolor': _THEME_FG,
        'axes.titlesize': 11,
        'axes.titleweight': 600,
        'axes.titlepad': 12,
        'axes.labelsize': 9,
        'axes.grid': True,
        'axes.axisbelow': True,
        'xtick.color': _THEME_MUTED,
        'ytick.color': _THEME_MUTED,
        'xtick.labelcolor': _THEME_MUTED,
        'ytick.labelcolor': _THEME_MUTED,
        'xtick.labelsize': 8,
        'ytick.labelsize': 8,
        'grid.color': _THEME_BORDER,
        'grid.alpha': _theme['grid_alpha'],
        'grid.linewidth': 0.7,
        'text.color': _THEME_FG,
        'font.family': ['DejaVu Sans', 'Arial', 'sans-serif'],
        'font.size': 9,
        'legend.facecolor': _THEME_SURFACE,
        'legend.edgecolor': _THEME_BORDER,
        'legend.labelcolor': _THEME_FG,
        'legend.framealpha': 0.9,
        'legend.fontsize': 8,
        'figure.edgecolor': _THEME_BG,
        'savefig.facecolor': _THEME_BG,
        'savefig.edgecolor': _THEME_BG,
        'savefig.bbox': 'tight',
        'axes.prop_cycle': matplotlib.cycler(color=_CHART_PALETTE),
        'axes.spines.top': False,
        'axes.spines.right': False,
        'axes.linewidth': 0.9,
    })
    def _sandbox_value_count(values):
        try:
            if isinstance(values, str):
                return 1
            return max(1, len(values))
        except Exception:
            return 1
    def _sandbox_bar_colors(count):
        return [_CHART_PALETTE[i % len(_CHART_PALETTE)] for i in range(count)]
    def _sandbox_axis_palette(index, horizontal=False):
        order = _CHART_HORIZONTAL_PALETTE_ORDER if horizontal else _CHART_VERTICAL_PALETTE_ORDER
        try:
            name = order[int(index) % len(order)]
            return list(_CHART_PALETTE_SETS[name])
        except Exception:
            return list(_CHART_DATA_PALETTE if horizontal else _CHART_VERTICAL_PALETTE)
    def _sandbox_interpolate_palette(palette, ratio):
        try:
            import matplotlib.colors as mcolors
            ratio = min(1.0, max(0.0, float(ratio)))
            scaled = ratio * (len(palette) - 1)
            lower = int(scaled)
            upper = min(len(palette) - 1, lower + 1)
            mix = scaled - lower
            lower_rgb = mcolors.to_rgb(palette[lower])
            upper_rgb = mcolors.to_rgb(palette[upper])
            rgb = tuple(lower_rgb[index] * (1.0 - mix) + upper_rgb[index] * mix for index in range(3))
            return mcolors.to_hex(rgb)
        except Exception:
            index = min(len(palette) - 1, max(0, int(round(ratio * (len(palette) - 1)))))
            return palette[index]
    def chart_palette(name='aurora', n=None, reverse=False):
        palette = list(_CHART_PALETTE_SETS.get(str(name or 'aurora').lower(), _CHART_PALETTE_SETS['aurora']))
        if reverse:
            palette = list(reversed(palette))
        if n is None:
            return palette
        try:
            count = max(1, int(n))
        except Exception:
            return palette
        if count <= 1:
            return [palette[-1]]
        return [
            _sandbox_interpolate_palette(palette, index / max(1, count - 1))
            for index in range(count)
        ]
    def use_chart_palette(name='aurora'):
        global _CHART_PALETTE, _CHART_DATA_PALETTE, _CHART_VERTICAL_PALETTE
        palette = list(_CHART_PALETTE_SETS.get(str(name or 'aurora').lower(), _CHART_PALETTE_SETS['aurora']))
        _CHART_PALETTE = palette
        _CHART_DATA_PALETTE = palette
        _CHART_VERTICAL_PALETTE = palette
        try:
            plt.rcParams['axes.prop_cycle'] = matplotlib.cycler(color=_CHART_PALETTE)
        except Exception:
            pass
        return palette
    def _sandbox_normalized_ratio(value, min_value, max_value):
        span = max_value - min_value
        if abs(span) < 1e-12:
            return 0.72
        return (value - min_value) / span
    def _sandbox_bar_colors_for_values(values, horizontal=False, palette=None):
        try:
            numeric_values = [float(value) for value in values]
        except Exception:
            return _sandbox_bar_colors(_sandbox_value_count(values))
        if len(numeric_values) < 3:
            return _sandbox_bar_colors(len(numeric_values))
        has_positive = any(value > 0 for value in numeric_values)
        has_negative = any(value < 0 for value in numeric_values)
        if not (has_positive and has_negative):
            min_value = min(numeric_values)
            max_value = max(numeric_values)
            palette = palette or (_CHART_DATA_PALETTE if horizontal else _CHART_VERTICAL_PALETTE)
            return [
                _sandbox_interpolate_palette(palette, _sandbox_normalized_ratio(value, min_value, max_value))
                for value in numeric_values
            ]
        max_positive = max([value for value in numeric_values if value > 0], default=1.0)
        max_negative = max([abs(value) for value in numeric_values if value < 0], default=1.0)
        colors = []
        for value in numeric_values:
            if value > 0:
                palette = _CHART_POSITIVE_PALETTE
                ratio = value / max_positive if max_positive else 0.0
            elif value < 0:
                palette = _CHART_NEGATIVE_PALETTE
                ratio = abs(value) / max_negative if max_negative else 0.0
            else:
                colors.append(_CHART_NEUTRAL_BAR)
                continue
            colors.append(_sandbox_interpolate_palette(palette, ratio))
        return colors
    def _sandbox_is_color_sequence(value, count):
        if value is None or isinstance(value, str):
            return False
        try:
            if hasattr(value, 'shape') and len(value.shape) > 1 and value.shape[0] >= min(count, 2):
                return True
        except Exception:
            pass
        if not isinstance(value, (list, tuple)):
            return False
        if len(value) in (3, 4):
            try:
                if all(isinstance(item, (int, float)) for item in value):
                    return False
            except Exception:
                pass
        return len(value) >= min(count, 2)
    def _sandbox_patch_signed_value(patch):
        try:
            width = float(patch.get_width())
            height = float(patch.get_height())
            return width if abs(width) > abs(height) else height
        except Exception:
            return 0.0
    def _sandbox_has_mixed_sign_bars(patches):
        values = [_sandbox_patch_signed_value(patch) for patch in patches]
        return any(value > 0 for value in values) and any(value < 0 for value in values)
    def _sandbox_patches_are_horizontal(patches):
        try:
            widths = [abs(float(patch.get_width())) for patch in patches]
            heights = [abs(float(patch.get_height())) for patch in patches]
            return (sum(widths) / max(1, len(widths))) > (sum(heights) / max(1, len(heights))) * 1.4
        except Exception:
            return False
    def _sandbox_hue_span(rgb_colors):
        try:
            import colorsys
            hues = sorted(colorsys.rgb_to_hsv(color[0], color[1], color[2])[0] for color in rgb_colors)
            if len(hues) < 2:
                return 0.0
            gaps = [hues[index + 1] - hues[index] for index in range(len(hues) - 1)]
            gaps.append((hues[0] + 1.0) - hues[-1])
            return 1.0 - max(gaps)
        except Exception:
            return 1.0
    def _sandbox_average_saturation(rgb_colors):
        try:
            import colorsys
            saturations = [colorsys.rgb_to_hsv(color[0], color[1], color[2])[1] for color in rgb_colors]
            return sum(saturations) / max(1, len(saturations))
        except Exception:
            return 1.0
    def _sandbox_should_recolor_bars(patches, colors):
        if len(patches) < 3 or len(patches) > 80:
            return False
        unique_colors = {tuple(round(component, 3) for component in color[:3]) for color in colors}
        if len(unique_colors) <= 1:
            return True
        if _sandbox_has_mixed_sign_bars(patches) and len(unique_colors) <= 3:
            return True
        rgb_colors = [color[:3] for color in colors]
        if len(unique_colors) <= 2:
            return True
        return _sandbox_hue_span(rgb_colors) < 0.24 or _sandbox_average_saturation(rgb_colors) < 0.28
    def _sandbox_mark_auto_bars(container):
        try:
            patches = getattr(container, 'patches', container)
            for patch in patches:
                setattr(patch, '_pine_auto_chart_colors', True)
        except Exception:
            pass
    def _sandbox_recolor_flat_bars(ax, palette=None, force=False):
        patches = []
        for patch in getattr(ax, 'patches', []):
            try:
                if (
                    patch.get_width() != 0
                    and patch.get_height() != 0
                    and not getattr(patch, '_pine_gradient_applied', False)
                ):
                    patches.append(patch)
            except Exception:
                pass
        try:
            colors = [
                tuple(float(component) for component in patch.get_facecolor())
                for patch in patches
            ]
        except Exception:
            return patches
        if not force and not _sandbox_should_recolor_bars(patches, colors):
            return patches
        values = [_sandbox_patch_signed_value(patch) for patch in patches]
        horizontal = _sandbox_patches_are_horizontal(patches)
        palette = palette or _sandbox_axis_palette(0, horizontal)
        for patch, color in zip(patches, _sandbox_bar_colors_for_values(values, horizontal, palette)):
            patch.set_facecolor(color)
            patch.set_edgecolor(_THEME_SURFACE)
            patch.set_linewidth(0.7)
        return patches
    def _sandbox_blend_color(color, target, amount):
        try:
            import matplotlib.colors as mcolors
            amount = min(1.0, max(0.0, float(amount)))
            source_rgb = mcolors.to_rgb(color)
            target_rgb = mcolors.to_rgb(target)
            return tuple(source_rgb[index] * (1.0 - amount) + target_rgb[index] * amount for index in range(3))
        except Exception:
            return color
    def _sandbox_bar_gradient_rgba(color, horizontal=False):
        try:
            import numpy as np
            base_alpha = color[3] if len(color) > 3 else 1.0
            start = _sandbox_blend_color(color, '#05070d', 0.28)
            middle = _sandbox_blend_color(color, '#ffffff', 0.16)
            end = _sandbox_blend_color(color, '#ffffff', 0.30)
            steps = 72
            gradient = np.zeros((steps, 1, 4), dtype=float)
            for index in range(steps):
                ratio = index / max(1, steps - 1)
                if ratio < 0.58:
                    local = ratio / 0.58
                    rgb = tuple(start[channel] * (1.0 - local) + middle[channel] * local for channel in range(3))
                else:
                    local = (ratio - 0.58) / 0.42
                    rgb = tuple(middle[channel] * (1.0 - local) + end[channel] * local for channel in range(3))
                gradient[index, 0, :3] = rgb
                gradient[index, 0, 3] = base_alpha
            if horizontal:
                gradient = np.transpose(gradient, (1, 0, 2))
            return gradient
        except Exception:
            return None
    def _sandbox_apply_bar_gradients(ax, patches=None):
        try:
            patches = list(patches) if patches is not None else [
                patch
                for patch in getattr(ax, 'patches', [])
                if patch.get_width() != 0 and patch.get_height() != 0
            ]
            if len(patches) == 0 or len(patches) > _SANDBOX_GRADIENT_BAR_LIMIT:
                return
            horizontal = _sandbox_patches_are_horizontal(patches)
            xlim = ax.get_xlim()
            ylim = ax.get_ylim()
            for patch in patches:
                if getattr(patch, '_pine_gradient_applied', False):
                    continue
                color = tuple(float(component) for component in patch.get_facecolor())
                if len(color) > 3 and color[3] <= 0.02:
                    continue
                gradient = _sandbox_bar_gradient_rgba(color, horizontal)
                if gradient is None:
                    continue
                x0 = float(patch.get_x())
                y0 = float(patch.get_y())
                x1 = x0 + float(patch.get_width())
                y1 = y0 + float(patch.get_height())
                if abs(x1 - x0) < 1e-12 or abs(y1 - y0) < 1e-12:
                    continue
                extent = (min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1))
                ax.imshow(
                    gradient,
                    extent=extent,
                    aspect='auto',
                    origin='lower',
                    interpolation='bicubic',
                    clip_path=patch,
                    clip_on=True,
                    zorder=patch.get_zorder() - 0.03,
                )
                patch.set_facecolor((color[0], color[1], color[2], 0.0))
                patch.set_edgecolor(_THEME_SURFACE)
                patch.set_linewidth(0.7)
                setattr(patch, '_pine_gradient_applied', True)
            ax.set_xlim(xlim)
            ax.set_ylim(ylim)
        except Exception:
            pass
    def _sandbox_restore_chart_rc():
        plt.rcParams.update({
            'figure.facecolor': _THEME_BG,
            'axes.facecolor': _THEME_SURFACE,
            'axes.edgecolor': _THEME_BORDER,
            'axes.labelcolor': _THEME_FG,
            'axes.titlecolor': _THEME_FG,
            'axes.grid': True,
            'axes.axisbelow': True,
            'xtick.color': _THEME_MUTED,
            'ytick.color': _THEME_MUTED,
            'grid.color': _THEME_BORDER,
            'grid.alpha': _theme['grid_alpha'],
            'text.color': _THEME_FG,
            'legend.facecolor': _THEME_SURFACE,
            'legend.edgecolor': _THEME_BORDER,
            'legend.labelcolor': _THEME_FG,
            'savefig.facecolor': _THEME_BG,
            'savefig.edgecolor': _THEME_BG,
            'axes.prop_cycle': matplotlib.cycler(color=_CHART_PALETTE),
        })
    def _sandbox_float(value, fallback=0.0):
        try:
            return float(value)
        except Exception:
            return fallback
    def ranked_bar_chart(labels, values, title=None, xlabel=None, top_n=12, palette='volatility', value_suffix='', sort='desc', by_abs=True):
        try:
            label_list = list(labels)
        except Exception:
            label_list = [labels]
        try:
            value_list = list(values)
        except Exception:
            value_list = [values]
        pairs = [
            (str(label), _sandbox_float(value))
            for label, value in zip(label_list, value_list)
        ]
        if len(pairs) == 0:
            fig, ax = plt.subplots(figsize=(8.8, 4.6))
            ax.set_title(title or 'No data')
            return fig, ax
        reverse = str(sort or 'desc').lower() != 'asc'
        if by_abs:
            pairs = sorted(pairs, key=lambda item: abs(item[1]), reverse=reverse)
        else:
            pairs = sorted(pairs, key=lambda item: item[1], reverse=reverse)
        try:
            count = max(1, int(top_n))
            pairs = pairs[:count]
        except Exception:
            pass
        chart_labels = [str(item[0]) for item in pairs]
        chart_values = [item[1] for item in pairs]
        height = min(7.4, max(4.4, 1.25 + len(chart_labels) * 0.42))
        fig, ax = plt.subplots(figsize=(8.8, height))
        colors = _sandbox_bar_colors_for_values(
            chart_values,
            horizontal=True,
            palette=chart_palette(palette or 'volatility', max(3, len(chart_values))),
        )
        bars = ax.barh(chart_labels, chart_values, color=colors)
        _sandbox_mark_auto_bars(bars)
        ax.invert_yaxis()
        ax.set_title(title or 'Ranked comparison')
        if xlabel:
            ax.set_xlabel(xlabel)
        if len(chart_values) > 0:
            max_abs = max(abs(value) for value in chart_values) or 1.0
            pad = max_abs * 0.025
            for bar, value in zip(bars, chart_values):
                x = value + (pad if value >= 0 else -pad)
                ha = 'left' if value >= 0 else 'right'
                label = f'{value:.2f}{value_suffix}'
                ax.text(x, bar.get_y() + bar.get_height() / 2, label, va='center', ha=ha, fontsize=8, color=_THEME_FG)
            if any(value < 0 for value in chart_values):
                ax.axvline(0, color=_THEME_BORDER, linewidth=0.9, alpha=0.9)
        return fig, ax
    def _market_ticker_rows(rows=None):
        if rows is None:
            import requests
            response = requests.get('https://api.binance.com/api/v3/ticker/24hr', timeout=12)
            response.raise_for_status()
            rows = response.json()
        return rows
    def _market_pair_records(rows=None, quote='USDT', min_quote_volume=0):
        rows = _market_ticker_rows(rows)
        quote = str(quote or 'USDT').upper()
        records = []
        blocked_parts = ('UP' + quote, 'DOWN' + quote, 'BULL' + quote, 'BEAR' + quote)
        for row in rows:
            try:
                symbol = str(row.get('symbol', '')).upper()
            except Exception:
                continue
            if quote and not symbol.endswith(quote):
                continue
            if any(part in symbol for part in blocked_parts):
                continue
            change = _sandbox_float(row.get('priceChangePercent'), None)
            quote_volume = _sandbox_float(row.get('quoteVolume'), 0.0)
            base_volume = _sandbox_float(row.get('volume'), 0.0)
            last_price = _sandbox_float(row.get('lastPrice'), 0.0)
            if quote_volume <= 0 and base_volume > 0 and last_price > 0:
                quote_volume = base_volume * last_price
            if quote_volume < float(min_quote_volume or 0):
                continue
            records.append({
                'symbol': symbol,
                'change': change,
                'quote_volume': quote_volume,
                'base_volume': base_volume,
                'last_price': last_price,
            })
        return records
    def market_volatility_rows(rows=None, top_n=10, quote='USDT', min_quote_volume=5000000):
        records = [
            item for item in _market_pair_records(rows, quote, min_quote_volume)
            if item.get('change') is not None
        ]
        records = sorted(records, key=lambda item: (abs(item['change']), item['quote_volume']), reverse=True)
        try:
            count = max(1, int(top_n))
        except Exception:
            count = 10
        selected = records[:count]
        return [
            {
                'PAIR': item['symbol'],
                '24H_CHANGE_%': round(item['change'], 2),
                '24H_VOLUME_M_USDT': round(item['quote_volume'] / 1_000_000, 2),
                'LAST_PRICE': item['last_price'],
            }
            for item in selected
        ]
    def market_volume_rows(rows=None, top_n=10, quote='USDT', min_quote_volume=0):
        records = sorted(
            _market_pair_records(rows, quote, min_quote_volume),
            key=lambda item: item['quote_volume'],
            reverse=True,
        )
        try:
            count = max(1, int(top_n))
        except Exception:
            count = 10
        selected = records[:count]
        return [
            {
                'PAIR': item['symbol'],
                '24H_VOLUME_M_USDT': round(item['quote_volume'] / 1_000_000, 2),
                '24H_CHANGE_%': None if item.get('change') is None else round(item['change'], 2),
                'LAST_PRICE': item['last_price'],
            }
            for item in selected
        ]
    def market_volatility_chart(rows=None, top_n=10, quote='USDT', min_quote_volume=5000000, title=None):
        table_rows = market_volatility_rows(rows, top_n, quote, min_quote_volume)
        labels = [item['PAIR'] for item in table_rows]
        changes = [item['24H_CHANGE_%'] for item in table_rows]
        fig, ax = ranked_bar_chart(
            labels,
            changes,
            title=title or f'Самые волатильные пары к {quote} сейчас',
            xlabel='Изменение за 24 часа, %',
            top_n=len(table_rows) or top_n,
            palette='volatility',
            value_suffix='%',
            sort='desc',
            by_abs=True,
        )
        selected = [
            (item['PAIR'], item['24H_CHANGE_%'], item['24H_VOLUME_M_USDT'] * 1_000_000)
            for item in table_rows
        ]
        return fig, ax, selected
    def market_volume_chart(rows=None, top_n=10, quote='USDT', min_quote_volume=0, title=None):
        table_rows = market_volume_rows(rows, top_n, quote, min_quote_volume)
        labels = [item['PAIR'] for item in table_rows]
        volumes_m = [item['24H_VOLUME_M_USDT'] for item in table_rows]
        fig, ax = ranked_bar_chart(
            labels,
            volumes_m,
            title=title or f'Highest 24h traded volume vs {quote}',
            xlabel=f'24h traded volume, {quote} millions',
            top_n=len(table_rows) or top_n,
            palette='reef',
            value_suffix='M',
            sort='desc',
            by_abs=False,
        )
        selected = [
            (item['PAIR'], item['24H_VOLUME_M_USDT'] * 1_000_000, None, item['LAST_PRICE'])
            for item in table_rows
        ]
        return fig, ax, selected
    def _sandbox_polish_figure(fig):
        try:
            fig.patch.set_facecolor(_THEME_BG)
            fig.patch.set_edgecolor(_THEME_BG)
            for axis_index, ax in enumerate(fig.get_axes()):
                ax.set_facecolor(_THEME_SURFACE)
                ax.grid(True, color=_THEME_BORDER, alpha=_theme['grid_alpha'], linewidth=0.7)
                ax.tick_params(axis='both', colors=_THEME_MUTED)
                ax.xaxis.label.set_color(_THEME_FG)
                ax.yaxis.label.set_color(_THEME_FG)
                ax.title.set_color(_THEME_FG)
                for spine in ax.spines.values():
                    spine.set_color(_THEME_BORDER)
                legend = ax.get_legend()
                if legend is not None:
                    legend.get_frame().set_facecolor(_THEME_SURFACE)
                    legend.get_frame().set_edgecolor(_THEME_BORDER)
                    for text in legend.get_texts():
                        text.set_color(_THEME_FG)
                existing_patches = [
                    patch
                    for patch in getattr(ax, 'patches', [])
                    if patch.get_width() != 0
                    and patch.get_height() != 0
                    and not getattr(patch, '_pine_gradient_applied', False)
                ]
                horizontal = _sandbox_patches_are_horizontal(existing_patches)
                auto_colored = any(getattr(patch, '_pine_auto_chart_colors', False) for patch in existing_patches)
                patches = _sandbox_recolor_flat_bars(
                    ax,
                    palette=_sandbox_axis_palette(axis_index, horizontal),
                    force=auto_colored,
                )
                _sandbox_apply_bar_gradients(ax, patches)
        except Exception:
            pass
    try:
        _orig_style_use = plt.style.use
        def _sandbox_style_use(*args, **kwargs):
            result = _orig_style_use(*args, **kwargs)
            _sandbox_restore_chart_rc()
            return result
        plt.style.use = _sandbox_style_use
    except Exception:
        pass
    try:
        from matplotlib.axes import Axes as _SandboxAxes
        _orig_axes_bar = _SandboxAxes.bar
        _orig_axes_barh = _SandboxAxes.barh
        def _sandbox_style_bar_kwargs(args, kwargs, horizontal=False):
            category_values = args[0] if args else kwargs.get('y' if horizontal else 'x', [])
            bar_values = (
                args[1]
                if len(args) > 1
                else kwargs.get('width' if horizontal else 'height', category_values)
            )
            count = _sandbox_value_count(category_values)
            has_color_sequence = (
                _sandbox_is_color_sequence(kwargs.get('color'), count)
                or _sandbox_is_color_sequence(kwargs.get('facecolor'), count)
            )
            auto_colored = False
            if count >= 3 and not has_color_sequence:
                kwargs.pop('facecolor', None)
                kwargs['color'] = _sandbox_bar_colors_for_values(bar_values, horizontal)
                auto_colored = True
            elif 'color' not in kwargs and 'facecolor' not in kwargs:
                kwargs['color'] = _sandbox_bar_colors_for_values(bar_values, horizontal)
                auto_colored = True
            kwargs.setdefault('edgecolor', _THEME_SURFACE)
            kwargs.setdefault('linewidth', 0.7)
            return kwargs, auto_colored
        def _sandbox_bar(self, *args, **kwargs):
            styled_kwargs, auto_colored = _sandbox_style_bar_kwargs(args, kwargs, False)
            container = _orig_axes_bar(self, *args, **styled_kwargs)
            if auto_colored:
                _sandbox_mark_auto_bars(container)
            return container
        def _sandbox_barh(self, *args, **kwargs):
            styled_kwargs, auto_colored = _sandbox_style_bar_kwargs(args, kwargs, True)
            container = _orig_axes_barh(self, *args, **styled_kwargs)
            if auto_colored:
                _sandbox_mark_auto_bars(container)
            return container
        _SandboxAxes.bar = _sandbox_bar
        _SandboxAxes.barh = _sandbox_barh
    except Exception:
        pass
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
            if '_sandbox_polish_figure' in globals():
                _sandbox_polish_figure(fig)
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
    execute_python_with_theme(code, timeout_secs, None).await
}

pub async fn execute_python_with_theme(
    code: &str,
    timeout_secs: u64,
    theme_id: Option<&str>,
) -> RunPythonResponse {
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
    let sandbox_theme_id = resolve_sandbox_theme_id(theme_id);
    let result = tokio::time::timeout(
        std::time::Duration::from_secs(timeout),
        Command::new(&python_cmd)
            .arg(&script_path)
            .env("_SANDBOX_DIR", sandbox_dir.to_str().unwrap_or("."))
            .env("_PINE_APP_THEME", sandbox_theme_id)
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
    Ok(Json(
        execute_python_with_theme(&req.code, req.timeout_secs, req.theme_id.as_deref()).await,
    ))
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_supported_chart_themes() {
        assert_eq!(resolve_sandbox_theme_id(Some("light-pro")), "light-pro");
        assert_eq!(resolve_sandbox_theme_id(Some("contrast")), "contrast");
        assert_eq!(resolve_sandbox_theme_id(Some("dark-pro")), "dark-pro");
        assert_eq!(resolve_sandbox_theme_id(Some("unknown")), "dark-pro");
        assert_eq!(resolve_sandbox_theme_id(None), "dark-pro");
    }

    #[test]
    fn python_preamble_contains_presentation_style_hooks() {
        assert!(PYTHON_PREAMBLE.contains("_PINE_APP_THEME"));
        assert!(PYTHON_PREAMBLE.contains("'light-pro'"));
        assert!(PYTHON_PREAMBLE.contains("_CHART_DATA_PALETTE"));
        assert!(PYTHON_PREAMBLE.contains("_CHART_PALETTE_SETS"));
        assert!(PYTHON_PREAMBLE.contains("'volatility'"));
        assert!(PYTHON_PREAMBLE.contains("chart_palette"));
        assert!(PYTHON_PREAMBLE.contains("ranked_bar_chart"));
        assert!(PYTHON_PREAMBLE.contains("market_volatility_chart"));
        assert!(PYTHON_PREAMBLE.contains("market_volatility_rows"));
        assert!(PYTHON_PREAMBLE.contains("market_volume_chart"));
        assert!(PYTHON_PREAMBLE.contains("market_volume_rows"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_axis_palette"));
        assert!(PYTHON_PREAMBLE.contains("_pine_auto_chart_colors"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_bar"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_polish_figure"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_recolor_flat_bars"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_apply_bar_gradients"));
        assert!(PYTHON_PREAMBLE.contains("_sandbox_is_color_sequence"));
        assert!(PYTHON_PREAMBLE.contains("axes.prop_cycle"));
    }

    #[tokio::test]
    async fn executes_single_color_bar_chart_with_theme_preamble() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
bars = plt.bar(['AAA', 'BBB', 'CCC', 'DDD'], [1, 2, 3, 4], color='skyblue')
colors = {tuple(round(component, 3) for component in bar.get_facecolor()[:3]) for bar in bars}
print(f'bar_color_count={len(colors)}')
plt.title('Volatility')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("bar_color_count=4"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn varies_auto_palette_between_axes() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
fig, axes = plt.subplots(2, 1)
bars_a = axes[0].bar(['A', 'B', 'C', 'D'], [1, 2, 3, 4], color='skyblue')
bars_b = axes[1].bar(['A', 'B', 'C', 'D'], [1, 2, 3, 4], color='skyblue')
_sandbox_polish_figure(fig)
colors_a = [tuple(round(component, 3) for component in bar.get_facecolor()[:3]) for bar in bars_a]
colors_b = [tuple(round(component, 3) for component in bar.get_facecolor()[:3]) for bar in bars_b]
print(f'palettes_vary={colors_a != colors_b}')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("palettes_vary=True"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn polishes_bar_charts_with_inner_gradients() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
fig, ax = plt.subplots()
ax.bar(['SOL', 'BTC', 'ETH', 'BNB'], [8.4, 5.1, 6.2, 3.7], color=chart_palette('ember', 4))
_sandbox_polish_figure(fig)
print(f'gradient_images={len(ax.images)}')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("gradient_images=4"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn polishes_repeated_color_sequences_into_chart_palette() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
bars = plt.barh(['AAA', 'BBB', 'CCC', 'DDD'], [-1, 2, -3, 4], color=['skyblue'] * 4)
_sandbox_polish_figure(plt.gcf())
colors = {tuple(round(component, 3) for component in bar.get_facecolor()[:3]) for bar in bars}
print(f'barh_color_count={len(colors)}')
plt.show()
"#,
            10,
            Some("light-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("barh_color_count=4"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn polishes_monotone_profit_palette_into_varied_market_palette() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
fig, ax = plt.subplots()
bars = ax.bar(['SOL', 'BTC', 'ETH', 'BNB', 'ADA', 'XRP'], [7.5, 6.2, 5.8, 4.2, 3.5, 2.9], color=chart_palette('profit', 6))
_sandbox_polish_figure(fig)
colors = {tuple(round(component, 3) for component in bar.get_facecolor()[:3]) for bar in bars}
print(f'profit_palette_color_count={len(colors)}')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("profit_palette_color_count=6"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn ranked_bar_chart_renders_one_polished_market_chart() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
fig, ax = ranked_bar_chart(
    ['SOLUSDT', 'ADAUSDT', 'ETHUSDT', 'BTCUSDT', 'BNBUSDT'],
    [7.5, 6.2, 5.8, 4.2, 3.5],
    title='Текущая волатильность пар',
    xlabel='Волатильность, %',
    value_suffix='%'
)
print(f'bar_count={len(ax.patches)}')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("bar_count=5"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn market_volatility_chart_uses_sample_market_rows() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
rows = [
    {'symbol': 'SOLUSDT', 'priceChangePercent': '7.5', 'quoteVolume': '20000000'},
    {'symbol': 'ADAUSDT', 'priceChangePercent': '-6.2', 'quoteVolume': '21000000'},
    {'symbol': 'ETHUSDT', 'priceChangePercent': '5.8', 'quoteVolume': '30000000'},
    {'symbol': 'LOWUSDT', 'priceChangePercent': '20.0', 'quoteVolume': '100'},
    {'symbol': 'BTCUSDT', 'priceChangePercent': '4.2', 'quoteVolume': '40000000'},
]
fig, ax, selected = market_volatility_chart(rows=rows, top_n=3, quote='USDT')
print('selected=' + ','.join(item[0] for item in selected))
print(f'bar_count={len(ax.patches)}')
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("selected=SOLUSDT,ADAUSDT,ETHUSDT"),
            "stdout: {}",
            response.stdout
        );
        assert!(
            response.stdout.contains("bar_count=3"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn market_volume_chart_uses_quote_volume_not_volatility() {
        let response = execute_python_with_theme(
            r#"
import matplotlib.pyplot as plt
rows = [
    {'symbol': 'SOLUSDT', 'priceChangePercent': '20.0', 'quoteVolume': '10000000'},
    {'symbol': 'BTCUSDT', 'priceChangePercent': '1.0', 'quoteVolume': '50000000'},
    {'symbol': 'ETHUSDT', 'priceChangePercent': '-2.0', 'quoteVolume': '40000000'},
    {'symbol': 'LOWUSDT', 'priceChangePercent': '200.0', 'quoteVolume': '100'},
]
fig, ax, selected = market_volume_chart(rows=rows, top_n=3, quote='USDT', min_quote_volume=1000)
print('selected=' + ','.join(item[0] for item in selected))
print('xlabel=' + ax.get_xlabel())
plt.show()
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response.stdout.contains("selected=BTCUSDT,ETHUSDT,SOLUSDT"),
            "stdout: {}",
            response.stdout
        );
        assert!(
            response.stdout.contains("24h traded volume"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.images.len(), 1);
        assert!(response.error.is_none());
    }

    #[tokio::test]
    async fn market_table_helpers_return_pair_rows() {
        let response = execute_python_with_theme(
            r#"
rows = [
    {'symbol': 'SOLUSDT', 'priceChangePercent': '7.5', 'quoteVolume': '20000000', 'lastPrice': '90'},
    {'symbol': 'BTCUSDT', 'priceChangePercent': '1.0', 'quoteVolume': '50000000', 'lastPrice': '70000'},
    {'symbol': 'ETHUSDT', 'priceChangePercent': '-2.0', 'quoteVolume': '40000000', 'lastPrice': '3500'},
    {'symbol': 'LOWUSDT', 'priceChangePercent': '200.0', 'quoteVolume': '100', 'lastPrice': '0.1'},
]
volatility = market_volatility_rows(rows=rows, top_n=3, quote='USDT', min_quote_volume=1000)
volume = market_volume_rows(rows=rows, top_n=2, quote='USDT', min_quote_volume=1000)
display(volatility, title='Volatility table')
display(volume, title='Volume table')
print('volatility=' + ','.join(item['PAIR'] for item in volatility))
print('volume=' + ','.join(item['PAIR'] for item in volume))
"#,
            10,
            Some("dark-pro"),
        )
        .await;

        assert_eq!(response.exit_code, Some(0), "stderr: {}", response.stderr);
        assert!(
            response
                .stdout
                .contains("volatility=SOLUSDT,ETHUSDT,BTCUSDT"),
            "stdout: {}",
            response.stdout
        );
        assert!(
            response.stdout.contains("volume=BTCUSDT,ETHUSDT"),
            "stdout: {}",
            response.stdout
        );
        assert_eq!(response.tables.len(), 2);
        assert_eq!(response.tables[0].headers[0], "PAIR");
        assert_eq!(response.tables[0].rows[0][0], serde_json::json!("SOLUSDT"));
        assert_eq!(response.tables[1].rows[0][0], serde_json::json!("BTCUSDT"));
        assert!(response.error.is_none());
    }
}

// в”Ђв”Ђв”Ђ Web fetch в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
