#define MAX_LOTS 1
#define MAX_EXIT_SPECS 1

// ============================================================
// Native CUDA Codegen — auto-generated prelude
// ============================================================
// NVRTC-compatible defines (no standard headers available)
#ifndef NAN
#define NAN __longlong_as_double(0x7FF8000000000000LL)
#endif
#ifndef INFINITY
#define INFINITY __longlong_as_double(0x7FF0000000000000LL)
#endif

// --- NaN helpers ---
__device__ __forceinline__ bool   d_isna(double v) { return isnan(v); }
__device__ __forceinline__ double d_na()           { return NAN; }
__device__ __forceinline__ double d_nz(double v, double r) { return isnan(v) ? r : v; }
__device__ __forceinline__ double d_nz0(double v) { return isnan(v) ? 0.0 : v; }
__device__ __forceinline__ bool   d_truthy(double v) { return !isnan(v) && v != 0.0; }
__device__ __forceinline__ double d_bool(bool b)   { return b ? 1.0 : 0.0; }
__device__ __forceinline__ double d_from_int(long long i) { return static_cast<double>(i); }
__device__ __forceinline__ long long d_to_int(double v) { return isnan(v) ? 0LL : static_cast<long long>(v); }

// --- Arithmetic (NaN-propagating) ---
__device__ __forceinline__ double d_add(double a, double b) {
    return (isnan(a) || isnan(b)) ? NAN : a + b;
}
__device__ __forceinline__ double d_sub(double a, double b) {
    return (isnan(a) || isnan(b)) ? NAN : a - b;
}
__device__ __forceinline__ double d_mul(double a, double b) {
    return (isnan(a) || isnan(b)) ? NAN : a * b;
}
__device__ __forceinline__ double d_div(double a, double b) {
    if (isnan(a) || isnan(b) || b == 0.0) return NAN;
    return a / b;
}
__device__ __forceinline__ double d_mod(double a, double b) {
    if (isnan(a) || isnan(b) || b == 0.0) return NAN;
    return fmod(a, b);
}
__device__ __forceinline__ double d_pow(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return pow(a, b);
}
__device__ __forceinline__ double d_neg(double a) {
    return isnan(a) ? NAN : -a;
}

// --- Comparison (returns 1.0 / 0.0 / NAN) ---
__device__ __forceinline__ double d_eq(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a == b) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_ne(double a, double b) {
    // na != na → true (Pine semantics via NaN)
    if (isnan(a) || isnan(b)) return 1.0;
    return (a != b) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_lt(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a < b) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_le(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a <= b) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_gt(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a > b) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_ge(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a >= b) ? 1.0 : 0.0;
}

// --- Logical ---
__device__ __forceinline__ double d_and(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    return (a != 0.0 && b != 0.0) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_or(double a, double b) {
    if (isnan(a) && isnan(b)) return NAN;
    bool ta = !isnan(a) && a != 0.0;
    bool tb = !isnan(b) && b != 0.0;
    return (ta || tb) ? 1.0 : 0.0;
}
__device__ __forceinline__ double d_not(double a) {
    if (isnan(a)) return NAN;
    return (a == 0.0) ? 1.0 : 0.0;
}

// --- Math standard library wrappers (NaN-safe) ---
__device__ __forceinline__ double d_abs(double a) { return isnan(a) ? NAN : fabs(a); }
__device__ __forceinline__ double d_sqrt(double a) { return (isnan(a) || a < 0.0) ? NAN : sqrt(a); }
__device__ __forceinline__ double d_log(double a) { return (isnan(a) || a <= 0.0) ? NAN : log(a); }
__device__ __forceinline__ double d_log10(double a) { return (isnan(a) || a <= 0.0) ? NAN : log10(a); }
__device__ __forceinline__ double d_exp(double a) { return isnan(a) ? NAN : exp(a); }
__device__ __forceinline__ double d_floor(double a) { return isnan(a) ? NAN : floor(a); }
__device__ __forceinline__ double d_ceil(double a) { return isnan(a) ? NAN : ceil(a); }
__device__ __forceinline__ double d_round(double a) { return isnan(a) ? NAN : round(a); }
__device__ __forceinline__ double d_sign(double a) {
    if (isnan(a)) return NAN;
    return (a > 0.0) ? 1.0 : (a < 0.0) ? -1.0 : 0.0;
}
__device__ __forceinline__ double d_sin(double a) { return isnan(a) ? NAN : sin(a); }
__device__ __forceinline__ double d_cos(double a) { return isnan(a) ? NAN : cos(a); }
__device__ __forceinline__ double d_tan(double a) { return isnan(a) ? NAN : tan(a); }
__device__ __forceinline__ double d_asin(double a) { return (isnan(a) || a < -1.0 || a > 1.0) ? NAN : asin(a); }
__device__ __forceinline__ double d_acos(double a) { return (isnan(a) || a < -1.0 || a > 1.0) ? NAN : acos(a); }
__device__ __forceinline__ double d_atan(double a) { return isnan(a) ? NAN : atan(a); }
__device__ __forceinline__ double d_max2(double a, double b) {
    if (isnan(a)) return b;
    if (isnan(b)) return a;
    return fmax(a, b);
}
__device__ __forceinline__ double d_min2(double a, double b) {
    if (isnan(a)) return b;
    if (isnan(b)) return a;
    return fmin(a, b);
}

// --- Fast arithmetic (no NaN checks — for compute-bound optimization) ---
// Used when operands are guaranteed non-NaN (e.g. OHLCV, constants, post-nz).
// Saves ~2 isnan() checks per operation = significant FP64 savings.
__device__ __forceinline__ double f_add(double a, double b) { return a + b; }
__device__ __forceinline__ double f_sub(double a, double b) { return a - b; }
__device__ __forceinline__ double f_mul(double a, double b) { return a * b; }
__device__ __forceinline__ double f_div(double a, double b) { return (b == 0.0) ? NAN : a / b; }
__device__ __forceinline__ double f_mod(double a, double b) { return (b == 0.0) ? NAN : fmod(a, b); }
__device__ __forceinline__ double f_div_int_v5(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    long long ib = d_to_int(b);
    if (ib == 0LL) return NAN;
    return d_from_int(d_to_int(a) / ib);
}
__device__ __forceinline__ double f_mod_int_v5(double a, double b) {
    if (isnan(a) || isnan(b)) return NAN;
    long long ib = d_to_int(b);
    if (ib == 0LL) return NAN;
    return d_from_int(d_to_int(a) % ib);
}
__device__ __forceinline__ double f_neg(double a) { return -a; }
__device__ __forceinline__ double f_eq(double a, double b) { return (a == b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_ne(double a, double b) { return (a != b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_lt(double a, double b) { return (a < b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_le(double a, double b) { return (a <= b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_gt(double a, double b) { return (a > b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_ge(double a, double b) { return (a >= b) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_and(double a, double b) { return (a != 0.0 && b != 0.0) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_or(double a, double b) { return (a != 0.0 || b != 0.0) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_not(double a) { return (a == 0.0) ? 1.0 : 0.0; }
__device__ __forceinline__ double f_abs(double a) { return fabs(a); }
__device__ __forceinline__ double f_sqrt(double a) { return (a < 0.0) ? NAN : sqrt(a); }
__device__ __forceinline__ double f_log(double a) { return (a <= 0.0) ? NAN : log(a); }
__device__ __forceinline__ double f_exp(double a) { return exp(a); }
__device__ __forceinline__ double f_floor(double a) { return floor(a); }
__device__ __forceinline__ double f_ceil(double a) { return ceil(a); }
__device__ __forceinline__ double f_round(double a) { return round(a); }
__device__ __forceinline__ double f_pow(double a, double b) { return pow(a, b); }
__device__ __forceinline__ double f_sign(double a) {
    return (a > 0.0) ? 1.0 : (a < 0.0) ? -1.0 : 0.0;
}
__device__ __forceinline__ double f_max2(double a, double b) { return fmax(a, b); }
__device__ __forceinline__ double f_min2(double a, double b) { return fmin(a, b); }
// Fast truthy: no NaN check — treat NaN as falsy (0.0 != 0.0 is true for NaN but we skip)
__device__ __forceinline__ bool f_truthy(double v) { return v != 0.0 && !isnan(v); }

// --- Series history helpers ---
// History is a flat buffer with per-slot offsets and depths:
//   hist[slot_offset + (bar % slot_depth)]
__device__ __forceinline__ double hist_load(
    const double* hist, int slot_offset, int bar, int offset, int slot_depth
) {
    int target = bar - offset;
    if (target < 0) return NAN;
    return hist[slot_offset + (target % slot_depth)];
}

__device__ __forceinline__ double hist_load_dyn(
    const double* hist, int slot_offset, int bar, double offset_d, int slot_depth
) {
    if (isnan(offset_d)) return NAN;
    int offset = static_cast<int>(offset_d);
    return hist_load(hist, slot_offset, bar, offset, slot_depth);
}

__device__ __forceinline__ void hist_store(
    double* hist, int slot_offset, int bar, double value, int slot_depth
) {
    hist[slot_offset + (bar % slot_depth)] = value;
}

// --- Timeframe alignment helpers (UTC only) ---
__device__ __forceinline__ long long gpu_floor_div_ll(long long a, long long b) {
    long long q = a / b;
    long long r = a % b;
    if (r != 0 && ((r < 0) != (b < 0))) --q;
    return q;
}

__device__ __forceinline__ long long gpu_time_align_step_utc(long long timestamp_ms, long long step_ms) {
    if (step_ms <= 0) return timestamp_ms;
    return gpu_floor_div_ll(timestamp_ms, step_ms) * step_ms;
}

__device__ __forceinline__ long long gpu_time_align_day_utc(long long timestamp_ms, long long day_mult) {
    const long long DAY_MS = 86400000LL;
    return gpu_time_align_step_utc(timestamp_ms, day_mult * DAY_MS);
}

__device__ __forceinline__ long long gpu_time_align_week_utc(long long timestamp_ms, long long week_mult) {
    const long long DAY_MS = 86400000LL;
    const long long WEEK_BASE_MS = 4LL * DAY_MS; // Monday 1970-01-05 00:00:00 UTC
    const long long WEEK_MS = 7LL * DAY_MS;
    long long step_ms = week_mult * WEEK_MS;
    if (step_ms <= 0) return timestamp_ms;
    return WEEK_BASE_MS + gpu_floor_div_ll(timestamp_ms - WEEK_BASE_MS, step_ms) * step_ms;
}

__device__ __forceinline__ long long gpu_days_from_civil(int y, unsigned m, unsigned d) {
    y -= m <= 2;
    const int era = (y >= 0 ? y : y - 399) / 400;
    const unsigned yoe = static_cast<unsigned>(y - era * 400);
    const int month_index = static_cast<int>(m) + (m > 2 ? -3 : 9);
    const unsigned doy =
        (153U * static_cast<unsigned>(month_index) + 2U) / 5U + d - 1U;
    const unsigned doe = yoe * 365U + yoe / 4U - yoe / 100U + doy;
    return static_cast<long long>(era) * 146097LL + static_cast<long long>(doe) - 719468LL;
}

__device__ __forceinline__ void gpu_civil_from_days(long long z, int* y, unsigned* m, unsigned* d) {
    z += 719468LL;
    const long long era = (z >= 0 ? z : z - 146096LL) / 146097LL;
    const unsigned doe = static_cast<unsigned>(z - era * 146097LL);
    const unsigned yoe =
        (doe - doe / 1460U + doe / 36524U - doe / 146096U) / 365U;
    const int y_full = static_cast<int>(yoe) + static_cast<int>(era) * 400;
    const unsigned doy = doe - (365U * yoe + yoe / 4U - yoe / 100U);
    const unsigned mp = (5U * doy + 2U) / 153U;
    *d = doy - (153U * mp + 2U) / 5U + 1U;
    *m = static_cast<unsigned>(static_cast<int>(mp) + (mp < 10U ? 3 : -9));
    *y = y_full + (*m <= 2U);
}

__device__ __forceinline__ long long gpu_time_align_month_utc(long long timestamp_ms, int month_mult) {
    const long long DAY_MS = 86400000LL;
    if (month_mult <= 0) return timestamp_ms;
    long long days_since_epoch = gpu_floor_div_ll(timestamp_ms, DAY_MS);
    int year = 1970;
    unsigned month = 1U;
    unsigned day = 1U;
    gpu_civil_from_days(days_since_epoch, &year, &month, &day);
    long long months_since_epoch =
        static_cast<long long>(year - 1970) * 12LL + static_cast<long long>(month) - 1LL;
    long long aligned_months =
        gpu_floor_div_ll(months_since_epoch, static_cast<long long>(month_mult)) *
        static_cast<long long>(month_mult);
    long long aligned_year_offset = gpu_floor_div_ll(aligned_months, 12LL);
    int aligned_year = 1970 + static_cast<int>(aligned_year_offset);
    long long aligned_month_zero = aligned_months - aligned_year_offset * 12LL;
    unsigned aligned_month = static_cast<unsigned>(aligned_month_zero + 1LL);
    long long aligned_days = gpu_days_from_civil(aligned_year, aligned_month, 1U);
    return aligned_days * DAY_MS;
}

// --- Bulk NaN initialization ---
// NaN pattern: 0x7FF8000000000000 → each byte is NOT uniform,
// so we fill via a simple unrolled loop (compiler will vectorize).
__device__ __forceinline__ void fill_nan(double* arr, int count) {
    for (int i = 0; i < count; i++) arr[i] = NAN;
}

// ============================================================
// GPU Array support
// ============================================================
// Arrays stored in per-thread local memory. Each register holding
// an "array handle" stores the slot index as a double.
// GPU_MAX_ARRAYS and GPU_ARRAY_CAPACITY are defined by the kernel.

#ifndef GPU_MAX_ARRAYS
#define GPU_MAX_ARRAYS 0
#endif
#ifndef GPU_ARRAY_CAPACITY
#define GPU_ARRAY_CAPACITY 1
#endif

struct GpuArray {
    double data[GPU_ARRAY_CAPACITY];
    int len;
};

__device__ __forceinline__ double gpu_arr_new(GpuArray* arrays, int slot, int size, double init_val) {
    GpuArray& a = arrays[slot];
    a.len = (size < GPU_ARRAY_CAPACITY) ? size : GPU_ARRAY_CAPACITY;
    double v = isnan(init_val) ? 0.0 : init_val;
    for (int i = 0; i < a.len; i++) a.data[i] = v;
    return static_cast<double>(slot);
}

__device__ __forceinline__ double gpu_arr_get(const GpuArray* arrays, double handle, double idx_d) {
    int s = static_cast<int>(handle);
    int i = static_cast<int>(idx_d);
    if (s < 0 || s >= GPU_MAX_ARRAYS || i < 0 || i >= arrays[s].len) return NAN;
    return arrays[s].data[i];
}

__device__ __forceinline__ void gpu_arr_set(GpuArray* arrays, double handle, double idx_d, double val) {
    int s = static_cast<int>(handle);
    int i = static_cast<int>(idx_d);
    if (s >= 0 && s < GPU_MAX_ARRAYS && i >= 0 && i < arrays[s].len)
        arrays[s].data[i] = val;
}

__device__ __forceinline__ void gpu_arr_push(GpuArray* arrays, double handle, double val) {
    int s = static_cast<int>(handle);
    if (s >= 0 && s < GPU_MAX_ARRAYS && arrays[s].len < GPU_ARRAY_CAPACITY)
        arrays[s].data[arrays[s].len++] = val;
}

__device__ __forceinline__ void gpu_arr_clear(GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s >= 0 && s < GPU_MAX_ARRAYS) arrays[s].len = 0;
}

__device__ __forceinline__ double gpu_arr_size(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return 0.0;
    return static_cast<double>(arrays[s].len);
}

__device__ __forceinline__ double gpu_arr_get_slot(const GpuArray* arrays, int slot, double idx_d) {
    int i = static_cast<int>(idx_d);
    const GpuArray& a = arrays[slot];
    if (i < 0 || i >= a.len) return NAN;
    return a.data[i];
}

__device__ __forceinline__ double gpu_arr_get_fixed_slot(
    const GpuArray* arrays, int slot, double idx_d, int fixed_len
) {
    int i = static_cast<int>(idx_d);
    if (i < 0 || i >= fixed_len) return NAN;
    return arrays[slot].data[i];
}

__device__ __forceinline__ void gpu_arr_set_slot(GpuArray* arrays, int slot, double idx_d, double val) {
    int i = static_cast<int>(idx_d);
    GpuArray& a = arrays[slot];
    if (i >= 0 && i < a.len) a.data[i] = val;
}

__device__ __forceinline__ void gpu_arr_set_fixed_slot(
    GpuArray* arrays, int slot, double idx_d, int fixed_len, double val
) {
    int i = static_cast<int>(idx_d);
    if (i >= 0 && i < fixed_len) arrays[slot].data[i] = val;
}

__device__ __forceinline__ void gpu_arr_push_slot(GpuArray* arrays, int slot, double val) {
    GpuArray& a = arrays[slot];
    if (a.len < GPU_ARRAY_CAPACITY) a.data[a.len++] = val;
}

__device__ __forceinline__ void gpu_arr_clear_slot(GpuArray* arrays, int slot) {
    arrays[slot].len = 0;
}

__device__ __forceinline__ double gpu_arr_size_slot(const GpuArray* arrays, int slot) {
    return static_cast<double>(arrays[slot].len);
}

__device__ __forceinline__ double gpu_arr_size_fixed_slot(int fixed_len) {
    return static_cast<double>(fixed_len);
}

__device__ __forceinline__ double gpu_arr_first(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    return arrays[s].data[0];
}

__device__ __forceinline__ double gpu_arr_first_slot(const GpuArray* arrays, int slot) {
    return arrays[slot].len == 0 ? NAN : arrays[slot].data[0];
}

__device__ __forceinline__ double gpu_arr_last(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    return arrays[s].data[arrays[s].len - 1];
}

__device__ __forceinline__ double gpu_arr_last_slot(const GpuArray* arrays, int slot) {
    return arrays[slot].len == 0 ? NAN : arrays[slot].data[arrays[slot].len - 1];
}

__device__ __forceinline__ double gpu_arr_pop(GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    return arrays[s].data[--arrays[s].len];
}

__device__ __forceinline__ double gpu_arr_remove(GpuArray* arrays, double handle, double idx_d) {
    int s = static_cast<int>(handle);
    int i = static_cast<int>(idx_d);
    if (s < 0 || s >= GPU_MAX_ARRAYS || i < 0 || i >= arrays[s].len) return NAN;
    double val = arrays[s].data[i];
    for (int j = i; j < arrays[s].len - 1; j++) arrays[s].data[j] = arrays[s].data[j + 1];
    arrays[s].len--;
    return val;
}

__device__ void gpu_arr_sort_asc(GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return;
    GpuArray& a = arrays[s];
    for (int i = 1; i < a.len; i++) {
        double key = a.data[i];
        int j = i - 1;
        while (j >= 0 && a.data[j] > key) { a.data[j + 1] = a.data[j]; j--; }
        a.data[j + 1] = key;
    }
}

__device__ void gpu_arr_sort_desc(GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return;
    GpuArray& a = arrays[s];
    for (int i = 1; i < a.len; i++) {
        double key = a.data[i];
        int j = i - 1;
        while (j >= 0 && a.data[j] < key) { a.data[j + 1] = a.data[j]; j--; }
        a.data[j + 1] = key;
    }
}

__device__ void gpu_arr_sort_asc_slot(GpuArray* arrays, int slot) {
    GpuArray& a = arrays[slot];
    for (int i = 1; i < a.len; i++) {
        double key = a.data[i];
        int j = i - 1;
        while (j >= 0 && a.data[j] > key) { a.data[j + 1] = a.data[j]; j--; }
        a.data[j + 1] = key;
    }
}

__device__ void gpu_arr_sort_desc_slot(GpuArray* arrays, int slot) {
    GpuArray& a = arrays[slot];
    for (int i = 1; i < a.len; i++) {
        double key = a.data[i];
        int j = i - 1;
        while (j >= 0 && a.data[j] < key) { a.data[j + 1] = a.data[j]; j--; }
        a.data[j + 1] = key;
    }
}

__device__ void gpu_arr_sort_asc_fixed_slot(GpuArray* arrays, int slot, int fixed_len) {
    for (int i = 1; i < fixed_len; i++) {
        double key = arrays[slot].data[i];
        int j = i - 1;
        while (j >= 0 && arrays[slot].data[j] > key) {
            arrays[slot].data[j + 1] = arrays[slot].data[j];
            j--;
        }
        arrays[slot].data[j + 1] = key;
    }
}

__device__ void gpu_arr_sort_desc_fixed_slot(GpuArray* arrays, int slot, int fixed_len) {
    for (int i = 1; i < fixed_len; i++) {
        double key = arrays[slot].data[i];
        int j = i - 1;
        while (j >= 0 && arrays[slot].data[j] < key) {
            arrays[slot].data[j + 1] = arrays[slot].data[j];
            j--;
        }
        arrays[slot].data[j + 1] = key;
    }
}

__device__ __forceinline__ double gpu_arr_sum(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return NAN;
    double sum = 0.0;
    for (int i = 0; i < arrays[s].len; i++) sum += arrays[s].data[i];
    return sum;
}

__device__ __forceinline__ double gpu_arr_sum_slot(const GpuArray* arrays, int slot) {
    double sum = 0.0;
    for (int i = 0; i < arrays[slot].len; i++) sum += arrays[slot].data[i];
    return sum;
}

__device__ __forceinline__ double gpu_arr_sum_fixed_slot(const GpuArray* arrays, int slot, int fixed_len) {
    double sum = 0.0;
    for (int i = 0; i < fixed_len; i++) sum += arrays[slot].data[i];
    return sum;
}

__device__ __forceinline__ double gpu_arr_avg(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < arrays[s].len; i++) sum += arrays[s].data[i];
    return sum / static_cast<double>(arrays[s].len);
}

__device__ __forceinline__ double gpu_arr_avg_slot(const GpuArray* arrays, int slot) {
    if (arrays[slot].len == 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < arrays[slot].len; i++) sum += arrays[slot].data[i];
    return sum / static_cast<double>(arrays[slot].len);
}

__device__ __forceinline__ double gpu_arr_avg_fixed_slot(const GpuArray* arrays, int slot, int fixed_len) {
    if (fixed_len <= 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < fixed_len; i++) sum += arrays[slot].data[i];
    return sum / static_cast<double>(fixed_len);
}

__device__ __forceinline__ double gpu_arr_stdev(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < arrays[s].len; i++) sum += arrays[s].data[i];
    double avg = sum / static_cast<double>(arrays[s].len);
    double var_sum = 0.0;
    for (int i = 0; i < arrays[s].len; i++) {
        double diff = arrays[s].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(arrays[s].len));
}

__device__ __forceinline__ double gpu_arr_stdev_slot(const GpuArray* arrays, int slot) {
    if (arrays[slot].len == 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < arrays[slot].len; i++) sum += arrays[slot].data[i];
    double avg = sum / static_cast<double>(arrays[slot].len);
    double var_sum = 0.0;
    for (int i = 0; i < arrays[slot].len; i++) {
        double diff = arrays[slot].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(arrays[slot].len));
}

__device__ __forceinline__ double gpu_arr_stdev_fixed_slot(const GpuArray* arrays, int slot, int fixed_len) {
    if (fixed_len <= 0) return NAN;
    double sum = 0.0;
    for (int i = 0; i < fixed_len; i++) sum += arrays[slot].data[i];
    double avg = sum / static_cast<double>(fixed_len);
    double var_sum = 0.0;
    for (int i = 0; i < fixed_len; i++) {
        double diff = arrays[slot].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(fixed_len));
}

__device__ __forceinline__ double gpu_arr_stdev_with_avg(
    const GpuArray* arrays, double handle, double avg
) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0 || isnan(avg)) return NAN;
    double var_sum = 0.0;
    for (int i = 0; i < arrays[s].len; i++) {
        double diff = arrays[s].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(arrays[s].len));
}

__device__ __forceinline__ double gpu_arr_stdev_slot_with_avg(
    const GpuArray* arrays, int slot, double avg
) {
    if (arrays[slot].len == 0 || isnan(avg)) return NAN;
    double var_sum = 0.0;
    for (int i = 0; i < arrays[slot].len; i++) {
        double diff = arrays[slot].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(arrays[slot].len));
}

__device__ __forceinline__ double gpu_arr_stdev_fixed_slot_with_avg(
    const GpuArray* arrays, int slot, int fixed_len, double avg
) {
    if (fixed_len <= 0 || isnan(avg)) return NAN;
    double var_sum = 0.0;
    for (int i = 0; i < fixed_len; i++) {
        double diff = arrays[slot].data[i] - avg;
        var_sum += diff * diff;
    }
    return sqrt(var_sum / static_cast<double>(fixed_len));
}

__device__ __forceinline__ double gpu_arr_max(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    double mx = arrays[s].data[0];
    for (int i = 1; i < arrays[s].len; i++) if (arrays[s].data[i] > mx) mx = arrays[s].data[i];
    return mx;
}

__device__ __forceinline__ double gpu_arr_max_slot(const GpuArray* arrays, int slot) {
    if (arrays[slot].len == 0) return NAN;
    double mx = arrays[slot].data[0];
    for (int i = 1; i < arrays[slot].len; i++) if (arrays[slot].data[i] > mx) mx = arrays[slot].data[i];
    return mx;
}

__device__ __forceinline__ double gpu_arr_max_fixed_slot(const GpuArray* arrays, int slot, int fixed_len) {
    if (fixed_len <= 0) return NAN;
    double mx = arrays[slot].data[0];
    for (int i = 1; i < fixed_len; i++) if (arrays[slot].data[i] > mx) mx = arrays[slot].data[i];
    return mx;
}

__device__ __forceinline__ double gpu_arr_min(const GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS || arrays[s].len == 0) return NAN;
    double mn = arrays[s].data[0];
    for (int i = 1; i < arrays[s].len; i++) if (arrays[s].data[i] < mn) mn = arrays[s].data[i];
    return mn;
}

__device__ __forceinline__ double gpu_arr_min_slot(const GpuArray* arrays, int slot) {
    if (arrays[slot].len == 0) return NAN;
    double mn = arrays[slot].data[0];
    for (int i = 1; i < arrays[slot].len; i++) if (arrays[slot].data[i] < mn) mn = arrays[slot].data[i];
    return mn;
}

__device__ __forceinline__ double gpu_arr_min_fixed_slot(const GpuArray* arrays, int slot, int fixed_len) {
    if (fixed_len <= 0) return NAN;
    double mn = arrays[slot].data[0];
    for (int i = 1; i < fixed_len; i++) if (arrays[slot].data[i] < mn) mn = arrays[slot].data[i];
    return mn;
}

__device__ __forceinline__ double gpu_arr_includes(const GpuArray* arrays, double handle, double val) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return 0.0;
    for (int i = 0; i < arrays[s].len; i++) if (arrays[s].data[i] == val) return 1.0;
    return 0.0;
}

__device__ __forceinline__ double gpu_arr_indexof(const GpuArray* arrays, double handle, double val) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return NAN;
    for (int i = 0; i < arrays[s].len; i++) if (arrays[s].data[i] == val) return static_cast<double>(i);
    return NAN;
}

__device__ __forceinline__ double gpu_arr_copy(GpuArray* arrays, double handle) {
    // Returns same handle — no separate copy in GPU context
    return handle;
}

__device__ __forceinline__ double gpu_arr_copy_to_slot(
    GpuArray* arrays, int dst_slot, double handle
) {
    GpuArray& dst = arrays[dst_slot];
    int src_slot = static_cast<int>(handle);
    if (src_slot < 0 || src_slot >= GPU_MAX_ARRAYS) {
        dst.len = 0;
        return static_cast<double>(dst_slot);
    }
    const GpuArray& src = arrays[src_slot];
    int len = (src.len < GPU_ARRAY_CAPACITY) ? src.len : GPU_ARRAY_CAPACITY;
    dst.len = len;
    for (int i = 0; i < len; i++) dst.data[i] = src.data[i];
    return static_cast<double>(dst_slot);
}

__device__ __forceinline__ void gpu_arr_fill(GpuArray* arrays, double handle, double val) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return;
    for (int i = 0; i < arrays[s].len; i++) arrays[s].data[i] = val;
}

__device__ __forceinline__ void gpu_arr_fill_fixed_slot(
    GpuArray* arrays, int slot, int fixed_len, double val
) {
    for (int i = 0; i < fixed_len; i++) arrays[slot].data[i] = val;
}

__device__ __forceinline__ void gpu_arr_reverse(GpuArray* arrays, double handle) {
    int s = static_cast<int>(handle);
    if (s < 0 || s >= GPU_MAX_ARRAYS) return;
    GpuArray& a = arrays[s];
    for (int i = 0; i < a.len / 2; i++) {
        double tmp = a.data[i]; a.data[i] = a.data[a.len - 1 - i]; a.data[a.len - 1 - i] = tmp;
    }
}

// ============================================================
// TA device functions
// ============================================================

// --- SMA (Simple Moving Average) — O(1) running-sum variant ---
// state: [running_sum, bar_count, cached_period]
// On each bar: sum += new_value; if enough bars, sum -= oldest_value.
// Returns NAN until `period` values are accumulated.
__device__ double d_ta_sma_running(
    double* state, double new_value, double oldest_value, double period_d, int bar
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    if (isnan(new_value)) return NAN;

    // Reset running sum if period changed
    if (state[2] != period_d) {
        state[0] = NAN;
        state[1] = 0.0;
        state[2] = period_d;
    }

    if (isnan(state[0])) {
        state[0] = new_value;
        state[1] = 1.0;
    } else {
        state[0] += new_value;
        state[1] += 1.0;
        // Once we have more than period values, subtract the oldest
        if (state[1] > static_cast<double>(period) && !isnan(oldest_value)) {
            state[0] -= oldest_value;
            state[1] -= 1.0;
        }
    }

    if (static_cast<int>(state[1]) < period) return NAN;
    return state[0] / static_cast<double>(period);
}

// --- SMA fallback — O(period) loop for non-history sources ---
__device__ double d_ta_sma(
    const double* hist, int slot_offset, int bar, double period_d, int slot_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double sum = 0.0;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot_offset, bar, i, slot_depth);
        if (isnan(v)) return NAN;
        sum += v;
    }
    return sum / static_cast<double>(period);
}

// SMA directly from a global series pointer (for OHLCV).
__device__ double d_ta_sma_global(
    const double* series, int bar, double period_d
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double sum = 0.0;
    for (int i = 0; i < period; i++) {
        double v = series[bar - i];
        if (isnan(v)) return NAN;
        sum += v;
    }
    return sum / static_cast<double>(period);
}

// --- EMA (Exponential Moving Average) ---
// state: [running_sum_or_prev_ema, seed_count]
__device__ double d_ta_ema(
    double* state, double value, double period_d
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    double alpha = 2.0 / (static_cast<double>(period) + 1.0);
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

// EMA with history-aware SMA seeding for history-backed sources.
__device__ __forceinline__ double d_ta_ema(
    double* state, const double* hist, int slot_offset, int bar, double value, double period_d, int slot_depth
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    double alpha = 2.0 / (static_cast<double>(period) + 1.0);
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = hist_load(hist, slot_offset, bar, i, slot_depth);
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_ema(
    double* state, const double* series, int bar, double value, double period_d
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    double alpha = 2.0 / (static_cast<double>(period) + 1.0);
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = series[bar - i];
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

// EMA with precomputed positive period and alpha.
__device__ __forceinline__ double d_ta_ema_alpha_period(
    double* state, double value, int period, double alpha
) {
    if (isnan(value) || isnan(alpha) || alpha <= 0.0) return NAN;
    if (period <= 0) return NAN;
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

// EMA with compile-time alpha for constant positive periods.
__device__ __forceinline__ double d_ta_ema_alpha(
    double* state, double value, double alpha
) {
    if (isnan(alpha) || alpha <= 0.0) return NAN;
    int period = static_cast<int>((2.0 / alpha) - 1.0 + 0.5);
    return d_ta_ema_alpha_period(state, value, period, alpha);
}

__device__ __forceinline__ double d_ta_ema_alpha_period(
    double* state, const double* hist, int slot_offset, int bar, double value, int period, double alpha, int slot_depth
) {
    if (isnan(value) || isnan(alpha) || alpha <= 0.0) return NAN;
    if (period <= 0) return NAN;
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = hist_load(hist, slot_offset, bar, i, slot_depth);
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_ema_alpha(
    double* state, const double* hist, int slot_offset, int bar, double value, double alpha, int slot_depth
) {
    int period = static_cast<int>((2.0 / alpha) - 1.0 + 0.5);
    return d_ta_ema_alpha_period(state, hist, slot_offset, bar, value, period, alpha, slot_depth);
}

__device__ __forceinline__ double d_ta_ema_alpha_period(
    double* state, const double* series, int bar, double value, int period, double alpha
) {
    if (isnan(value) || isnan(alpha) || alpha <= 0.0) return NAN;
    if (period <= 0) return NAN;
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = series[bar - i];
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_ema_alpha(
    double* state, const double* series, int bar, double value, double alpha
) {
    int period = static_cast<int>((2.0 / alpha) - 1.0 + 0.5);
    return d_ta_ema_alpha_period(state, series, bar, value, period, alpha);
}

__device__ __forceinline__ void d_ta_ema_alpha_pair_period(
    double* state0,
    double* state1,
    double value,
    int period0,
    double alpha0,
    int period1,
    double alpha1,
    double* out0,
    double* out1
) {
    if (isnan(value)) {
        *out0 = NAN;
        *out1 = NAN;
        return;
    }
    *out0 = d_ta_ema_alpha_period(state0, value, period0, alpha0);
    *out1 = d_ta_ema_alpha_period(state1, value, period1, alpha1);
}

__device__ __forceinline__ void d_ta_ema_alpha_pair_period(
    double* state0,
    double* state1,
    const double* hist,
    int slot_offset,
    int bar,
    double value,
    int period0,
    double alpha0,
    int period1,
    double alpha1,
    int slot_depth,
    double* out0,
    double* out1
) {
    if (isnan(value)) {
        *out0 = NAN;
        *out1 = NAN;
        return;
    }
    *out0 = d_ta_ema_alpha_period(state0, hist, slot_offset, bar, value, period0, alpha0, slot_depth);
    *out1 = d_ta_ema_alpha_period(state1, hist, slot_offset, bar, value, period1, alpha1, slot_depth);
}

__device__ __forceinline__ void d_ta_ema_alpha_pair_period(
    double* state0,
    double* state1,
    const double* series,
    int bar,
    double value,
    int period0,
    double alpha0,
    int period1,
    double alpha1,
    double* out0,
    double* out1
) {
    if (isnan(value)) {
        *out0 = NAN;
        *out1 = NAN;
        return;
    }
    *out0 = d_ta_ema_alpha_period(state0, series, bar, value, period0, alpha0);
    *out1 = d_ta_ema_alpha_period(state1, series, bar, value, period1, alpha1);
}

// EMA with cached per-thread alpha for invariant, non-constant periods.
__device__ __forceinline__ double d_ta_ema_cached_alpha(
    double* state, double value, double period_d, double alpha
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_ema_cached_alpha(
    double* state, const double* hist, int slot_offset, int bar, double value, double period_d, double alpha, int slot_depth
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = hist_load(hist, slot_offset, bar, i, slot_depth);
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_ema_cached_alpha(
    double* state, const double* series, int bar, double value, double period_d, double alpha
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(state[1])) {
        if (bar < period - 1) return NAN;
        double sum = value;
        for (int i = 1; i < period; i++) {
            double v = series[bar - i];
            if (isnan(v)) return NAN;
            sum += v;
        }
        state[0] = sum / static_cast<double>(period);
        state[1] = static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

// --- RMA (Running Moving Average, Wilder's smoothing) ---
// state: [running_sum_or_prev_rma, seed_count]
__device__ double d_ta_rma(
    double* state, double value, double period_d
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    double alpha = 1.0 / static_cast<double>(period);
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_rma_alpha(
    double* state, double value, double alpha
) {
    if (isnan(value) || isnan(alpha) || alpha <= 0.0) return NAN;
    int period = static_cast<int>((1.0 / alpha) + 0.5);
    if (period <= 0) return NAN;
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ __forceinline__ double d_ta_rma_cached_alpha(
    double* state, double value, double period_d, double alpha
) {
    if (isnan(period_d) || isnan(value)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(state[1])) {
        state[0] = value;
        state[1] = 1.0;
        return (period == 1) ? value : NAN;
    }
    if (state[1] < static_cast<double>(period)) {
        state[0] += value;
        state[1] += 1.0;
        if (state[1] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * value + (1.0 - alpha) * state[0];
    return state[0];
}

// --- RSI (Relative Strength Index) ---
// state: [gain_sum_or_avg_gain, loss_sum_or_avg_loss, diff_count]
__device__ __forceinline__ double d_ta_rsi_value(double avg_gain, double avg_loss) {
    if (avg_loss == 0.0) return (avg_gain == 0.0) ? NAN : 100.0;
    return 100.0 * avg_gain / (avg_gain + avg_loss);
}

__device__ __forceinline__ double d_ta_rsi_alpha_gain_loss(
    double* state, double gain, double loss, int period, double alpha
) {
    if (period <= 0) return NAN;
    const double period_f = static_cast<double>(period);
    const double keep = 1.0 - alpha;
    if (isnan(state[2])) {
        state[0] = gain;
        state[1] = loss;
        state[2] = 1.0;
        return (period == 1) ? d_ta_rsi_value(state[0], state[1]) : NAN;
    }
    if (state[2] < period_f) {
        state[0] += gain;
        state[1] += loss;
        state[2] += 1.0;
        if (state[2] < period_f) return NAN;
        state[0] /= period_f;
        state[1] /= period_f;
    } else {
        state[0] = alpha * gain + keep * state[0];
        state[1] = alpha * loss + keep * state[1];
    }
    return d_ta_rsi_value(state[0], state[1]);
}

__device__ __noinline__ double d_ta_rsi(
    double* state, double value, double prev_value, double period_d
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    if (isnan(value) || isnan(prev_value)) return NAN;
    double change = value - prev_value;
    double gain = (change > 0.0) ? change : 0.0;
    double loss = (change < 0.0) ? -change : 0.0;
    const double period_f = static_cast<double>(period);
    double alpha = 1.0 / period_f;
    const double keep = 1.0 - alpha;
    if (isnan(state[2])) {
        state[0] = gain;
        state[1] = loss;
        state[2] = 1.0;
        return (period == 1) ? d_ta_rsi_value(state[0], state[1]) : NAN;
    }
    if (state[2] < period_f) {
        state[0] += gain;
        state[1] += loss;
        state[2] += 1.0;
        if (state[2] < period_f) return NAN;
        state[0] /= period_f;
        state[1] /= period_f;
    } else {
        state[0] = alpha * gain + keep * state[0];
        state[1] = alpha * loss + keep * state[1];
    }
    return d_ta_rsi_value(state[0], state[1]);
}

__device__ __forceinline__ double d_ta_rsi_alpha(
    double* state, double value, double prev_value, int period, double alpha
) {
    if (period <= 0) return NAN;
    if (isnan(value) || isnan(prev_value)) return NAN;
    double change = value - prev_value;
    double gain = (change > 0.0) ? change : 0.0;
    double loss = (change < 0.0) ? -change : 0.0;
    return d_ta_rsi_alpha_gain_loss(state, gain, loss, period, alpha);
}

__device__ __forceinline__ void d_ta_rsi_alpha_pair(
    double* state0,
    double* state1,
    double value,
    double prev_value,
    int period0,
    double alpha0,
    int period1,
    double alpha1,
    double* out0,
    double* out1
) {
    if (isnan(value) || isnan(prev_value)) {
        *out0 = NAN;
        *out1 = NAN;
        return;
    }
    double change = value - prev_value;
    double gain = (change > 0.0) ? change : 0.0;
    double loss = (change < 0.0) ? -change : 0.0;
    *out0 = d_ta_rsi_alpha_gain_loss(state0, gain, loss, period0, alpha0);
    *out1 = d_ta_rsi_alpha_gain_loss(state1, gain, loss, period1, alpha1);
}

__device__ __noinline__ double d_ta_rsi_cached_alpha(
    double* state, double value, double prev_value, double period_d, double alpha
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(value) || isnan(prev_value)) return NAN;
    const double period_f = static_cast<double>(period);
    const double keep = 1.0 - alpha;
    double change = value - prev_value;
    double gain = (change > 0.0) ? change : 0.0;
    double loss = (change < 0.0) ? -change : 0.0;
    if (isnan(state[2])) {
        state[0] = gain;
        state[1] = loss;
        state[2] = 1.0;
        return (period == 1) ? d_ta_rsi_value(state[0], state[1]) : NAN;
    }
    if (state[2] < period_f) {
        state[0] += gain;
        state[1] += loss;
        state[2] += 1.0;
        if (state[2] < period_f) return NAN;
        state[0] /= period_f;
        state[1] /= period_f;
    } else {
        state[0] = alpha * gain + keep * state[0];
        state[1] = alpha * loss + keep * state[1];
    }
    return d_ta_rsi_value(state[0], state[1]);
}

// --- ATR (Average True Range) ---
// state: [tr_sum_or_prev_atr, prev_close, tr_count]
__device__ double d_ta_atr(
    double* state, double high, double low, double close, double period_d
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    if (isnan(high) || isnan(low) || isnan(close)) return NAN;
    double tr;
    if (isnan(state[1])) {
        tr = high - low;
    } else {
        double hl = high - low;
        double hc = fabs(high - state[1]);
        double lc = fabs(low - state[1]);
        tr = fmax(hl, fmax(hc, lc));
    }
    state[1] = close;
    double alpha = 1.0 / static_cast<double>(period);
    if (isnan(state[2])) {
        state[0] = tr;
        state[2] = 1.0;
        return (period == 1) ? tr : NAN;
    }
    if (state[2] < static_cast<double>(period)) {
        state[0] += tr;
        state[2] += 1.0;
        if (state[2] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * tr + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ double d_ta_atr_alpha(
    double* state, double high, double low, double close, int period, double alpha
) {
    if (period <= 0) return NAN;
    if (isnan(high) || isnan(low) || isnan(close)) return NAN;
    double tr;
    if (isnan(state[1])) {
        tr = high - low;
    } else {
        double hl = high - low;
        double hc = fabs(high - state[1]);
        double lc = fabs(low - state[1]);
        tr = fmax(hl, fmax(hc, lc));
    }
    state[1] = close;
    if (isnan(state[2])) {
        state[0] = tr;
        state[2] = 1.0;
        return (period == 1) ? tr : NAN;
    }
    if (state[2] < static_cast<double>(period)) {
        state[0] += tr;
        state[2] += 1.0;
        if (state[2] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * tr + (1.0 - alpha) * state[0];
    return state[0];
}

__device__ double d_ta_atr_cached_alpha(
    double* state, double high, double low, double close, double period_d, double alpha
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || isnan(alpha)) return NAN;
    if (isnan(high) || isnan(low) || isnan(close)) return NAN;
    double tr;
    if (isnan(state[1])) {
        tr = high - low;
    } else {
        double hl = high - low;
        double hc = fabs(high - state[1]);
        double lc = fabs(low - state[1]);
        tr = fmax(hl, fmax(hc, lc));
    }
    state[1] = close;
    if (isnan(state[2])) {
        state[0] = tr;
        state[2] = 1.0;
        return (period == 1) ? tr : NAN;
    }
    if (state[2] < static_cast<double>(period)) {
        state[0] += tr;
        state[2] += 1.0;
        if (state[2] < static_cast<double>(period)) return NAN;
        state[0] /= static_cast<double>(period);
        return state[0];
    }
    state[0] = alpha * tr + (1.0 - alpha) * state[0];
    return state[0];
}

// --- Crossover / Crossunder ---
// Uses explicit previous values stored externally.
__device__ double d_ta_crossover(double curr_a, double curr_b, double prev_a, double prev_b) {
    if (isnan(curr_a) || isnan(curr_b) || isnan(prev_a) || isnan(prev_b)) return NAN;
    return (prev_a <= prev_b && curr_a > curr_b) ? 1.0 : 0.0;
}

__device__ double d_ta_crossunder(double curr_a, double curr_b, double prev_a, double prev_b) {
    if (isnan(curr_a) || isnan(curr_b) || isnan(prev_a) || isnan(prev_b)) return NAN;
    return (prev_a >= prev_b && curr_a < curr_b) ? 1.0 : 0.0;
}

// --- Highest / Lowest over N bars ---
__device__ double d_ta_highest(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double best = -1e308;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, i, hist_depth);
        if (isnan(v)) return NAN;
        if (v > best) best = v;
    }
    return best;
}

__device__ double d_ta_lowest(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double best = 1e308;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, i, hist_depth);
        if (isnan(v)) return NAN;
        if (v < best) best = v;
    }
    return best;
}

// --- STDEV (Standard Deviation) ---
__device__ double d_ta_stdev(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double sum = 0.0;
    double sum2 = 0.0;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, i, hist_depth);
        if (isnan(v)) return NAN;
        sum += v;
        sum2 += v * v;
    }
    double mean = sum / static_cast<double>(period);
    double variance = sum2 / static_cast<double>(period) - mean * mean;
    return (variance > 0.0) ? sqrt(variance) : 0.0;
}

// --- True Range ---
__device__ double d_ta_tr(double high, double low, double prev_close) {
    if (isnan(high) || isnan(low)) return NAN;
    if (isnan(prev_close)) return high - low;
    double hl = high - low;
    double hc = fabs(high - prev_close);
    double lc = fabs(low - prev_close);
    return fmax(hl, fmax(hc, lc));
}

// --- Change ---
__device__ double d_ta_change(double curr, double prev) {
    if (isnan(curr) || isnan(prev)) return NAN;
    return curr - prev;
}

// --- ROC (Rate of Change) ---
__device__ double d_ta_roc(double curr, double prev) {
    if (isnan(curr) || isnan(prev) || prev == 0.0) return NAN;
    return (curr - prev) / prev * 100.0;
}

// --- Momentum ---
__device__ double d_ta_mom(double curr, double prev) {
    if (isnan(curr) || isnan(prev)) return NAN;
    return curr - prev;
}

// --- CUM (Cumulative Sum) ---
// state: [running_sum]
__device__ double d_ta_cum(double* state, double value) {
    if (isnan(value)) return state[0];
    if (isnan(state[0])) {
        state[0] = value;
    } else {
        state[0] += value;
    }
    return state[0];
}

// --- Rising / Falling ---
__device__ double d_ta_rising(
    double current, const double* hist, int slot, int bar, double length_d, int hist_depth
) {
    if (isnan(length_d)) return NAN;
    int length = static_cast<int>(length_d);
    if (length <= 0 || bar < length) return NAN;
    for (int i = 0; i < length; i++) {
        double curr = (i == 0) ? current : hist_load(hist, slot, bar, i, hist_depth);
        double prev = hist_load(hist, slot, bar, i + 1, hist_depth);
        if (isnan(curr) || isnan(prev) || curr <= prev) return 0.0;
    }
    return 1.0;
}

__device__ double d_ta_falling(
    double current, const double* hist, int slot, int bar, double length_d, int hist_depth
) {
    if (isnan(length_d)) return NAN;
    int length = static_cast<int>(length_d);
    if (length <= 0 || bar < length) return NAN;
    for (int i = 0; i < length; i++) {
        double curr = (i == 0) ? current : hist_load(hist, slot, bar, i, hist_depth);
        double prev = hist_load(hist, slot, bar, i + 1, hist_depth);
        if (isnan(curr) || isnan(prev) || curr >= prev) return 0.0;
    }
    return 1.0;
}

// --- Barssince ---
// state: [bars_since_last_true]
__device__ double d_ta_barssince(double* state, double condition) {
    if (d_truthy(condition)) {
        state[0] = 0.0;
        return 0.0;
    }
    if (isnan(state[0])) return NAN;
    state[0] += 1.0;
    return state[0];
}

// --- WMA (Weighted Moving Average) ---
__device__ double d_ta_wma(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double wsum = 0.0;
    double denom = 0.0;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, i, hist_depth);
        if (isnan(v)) return NAN;
        double w = static_cast<double>(period - i);
        wsum += v * w;
        denom += w;
    }
    return wsum / denom;
}

// --- Bollinger Bands ---
// Returns middle band (SMA). Upper/Lower computed by caller.
__device__ double d_ta_bbands_mid(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    return d_ta_sma(hist, slot, bar, period_d, hist_depth);
}

__device__ double d_ta_bbands_upper(
    const double* hist, int slot, int bar, double period_d, double mult_d, int hist_depth
) {
    double mid = d_ta_sma(hist, slot, bar, period_d, hist_depth);
    double sd = d_ta_stdev(hist, slot, bar, period_d, hist_depth);
    if (isnan(mid) || isnan(sd) || isnan(mult_d)) return NAN;
    return mid + mult_d * sd;
}

__device__ double d_ta_bbands_lower(
    const double* hist, int slot, int bar, double period_d, double mult_d, int hist_depth
) {
    double mid = d_ta_sma(hist, slot, bar, period_d, hist_depth);
    double sd = d_ta_stdev(hist, slot, bar, period_d, hist_depth);
    if (isnan(mid) || isnan(sd) || isnan(mult_d)) return NAN;
    return mid - mult_d * sd;
}

// --- VWMA (Volume Weighted Moving Average) ---
// args: source hist slot, volume hist slot, period
__device__ double d_ta_vwma(
    const double* hist, int src_slot, int vol_slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double sum_sv = 0.0;
    double sum_v = 0.0;
    for (int i = 0; i < period; i++) {
        double s = hist_load(hist, src_slot, bar, i, hist_depth);
        double v = hist_load(hist, vol_slot, bar, i, hist_depth);
        if (isnan(s) || isnan(v)) return NAN;
        sum_sv += s * v;
        sum_v += v;
    }
    return (sum_v != 0.0) ? sum_sv / sum_v : NAN;
}

// --- HMA (Hull Moving Average) ---
// HMA(n) = WMA(2*WMA(n/2) - WMA(n), sqrt(n))
// Simplified: uses SMA as stand-in for WMA-based computation
__device__ double d_ta_hma(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 1) return NAN;
    int half = period / 2;
    int sqr = static_cast<int>(sqrt(static_cast<double>(period)));
    if (sqr < 1) sqr = 1;
    double wma_half = d_ta_wma(hist, slot, bar, static_cast<double>(half), hist_depth);
    double wma_full = d_ta_wma(hist, slot, bar, period_d, hist_depth);
    if (isnan(wma_half) || isnan(wma_full)) return NAN;
    // Approximate: 2*WMA(half) - WMA(full) — final WMA(sqrt) needs intermediate series
    return 2.0 * wma_half - wma_full;
}

// --- ALMA (Arnaud Legoux Moving Average) ---
// args: source hist slot, period, offset_pct (0.85), sigma (6)
__device__ double d_ta_alma(
    const double* hist, int slot, int bar, double period_d, double offset_pct, double sigma, int hist_depth
) {
    if (isnan(period_d) || isnan(offset_pct) || isnan(sigma)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double m = offset_pct * static_cast<double>(period - 1);
    double s = static_cast<double>(period) / sigma;
    double norm = 0.0;
    double wsum = 0.0;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, period - 1 - i, hist_depth);
        if (isnan(v)) return NAN;
        double w = exp(-0.5 * pow((static_cast<double>(i) - m) / s, 2.0));
        norm += w;
        wsum += v * w;
    }
    return (norm > 0.0) ? wsum / norm : NAN;
}

// --- Linear Regression ---
// state: [sum_y, sum_xy, last_bar, cached_period]
__device__ double d_ta_linreg_period(
    double* state,
    const double* hist,
    int slot,
    int bar,
    double new_value,
    int period,
    double offset_d,
    int hist_depth
) {
    if (isnan(new_value) || isnan(offset_d)) return NAN;
    if (period <= 1 || bar < period - 1) return NAN;

    double sum_y = 0.0;
    double sum_xy = 0.0;
    bool period_mismatch = isnan(state[3]) || static_cast<int>(state[3]) != period;
    int cached_bar = static_cast<int>(state[2]);
    bool can_reuse_same_bar = !period_mismatch && cached_bar == bar;
    bool can_roll_forward = !period_mismatch && cached_bar == bar - 1;

    if (can_reuse_same_bar) {
        sum_y = state[0];
        sum_xy = state[1];
    } else if (can_roll_forward) {
        double oldest = hist_load(hist, slot, bar, period, hist_depth);
        if (isnan(oldest)) return NAN;
        double prev_sum_y = state[0];
        sum_y = prev_sum_y - oldest + new_value;
        sum_xy = state[1] - prev_sum_y + oldest
            + static_cast<double>(period - 1) * new_value;
    } else {
        for (int i = 0; i < period; i++) {
            double y = hist_load(hist, slot, bar, period - 1 - i, hist_depth);
            if (isnan(y)) return NAN;
            double x = static_cast<double>(i);
            sum_y += y;
            sum_xy += x * y;
        }
    }

    state[0] = sum_y;
    state[1] = sum_xy;
    state[2] = static_cast<double>(bar);
    state[3] = static_cast<double>(period);

    double n = static_cast<double>(period);
    double sum_x = (n - 1.0) * n * 0.5;
    double sum_x2 = (n - 1.0) * n * (2.0 * n - 1.0) / 6.0;
    double denom = n * sum_x2 - sum_x * sum_x;
    if (denom == 0.0) return NAN;
    double slope = (n * sum_xy - sum_x * sum_y) / denom;
    double intercept = (sum_y - slope * sum_x) / n;
    return slope * (n - 1.0 - offset_d) + intercept;
}

__device__ double d_ta_linreg_slope_period(
    double* state,
    const double* hist,
    int slot,
    int bar,
    double new_value,
    int period,
    int hist_depth
) {
    if (isnan(new_value)) return NAN;
    if (period <= 1 || bar < period - 1) return NAN;

    double sum_y = 0.0;
    double sum_xy = 0.0;
    bool period_mismatch = isnan(state[3]) || static_cast<int>(state[3]) != period;
    int cached_bar = static_cast<int>(state[2]);
    bool can_reuse_same_bar = !period_mismatch && cached_bar == bar;
    bool can_roll_forward = !period_mismatch && cached_bar == bar - 1;

    if (can_reuse_same_bar) {
        sum_y = state[0];
        sum_xy = state[1];
    } else if (can_roll_forward) {
        double oldest = hist_load(hist, slot, bar, period, hist_depth);
        if (isnan(oldest)) return NAN;
        double prev_sum_y = state[0];
        sum_y = prev_sum_y - oldest + new_value;
        sum_xy = state[1] - prev_sum_y + oldest
            + static_cast<double>(period - 1) * new_value;
    } else {
        for (int i = 0; i < period; i++) {
            double y = hist_load(hist, slot, bar, period - 1 - i, hist_depth);
            if (isnan(y)) return NAN;
            double x = static_cast<double>(i);
            sum_y += y;
            sum_xy += x * y;
        }
    }

    state[0] = sum_y;
    state[1] = sum_xy;
    state[2] = static_cast<double>(bar);
    state[3] = static_cast<double>(period);

    double n = static_cast<double>(period);
    double sum_x = (n - 1.0) * n * 0.5;
    double sum_x2 = (n - 1.0) * n * (2.0 * n - 1.0) / 6.0;
    double denom = n * sum_x2 - sum_x * sum_x;
    if (denom == 0.0) return NAN;
    return (n * sum_xy - sum_x * sum_y) / denom;
}

__device__ double d_ta_linreg(
    double* state,
    const double* hist,
    int slot,
    int bar,
    double new_value,
    double period_d,
    double offset_d,
    int hist_depth
) {
    int period = static_cast<int>(period_d);
    return d_ta_linreg_period(state, hist, slot, bar, new_value, period, offset_d, hist_depth);
}

__device__ double d_ta_linreg_slope(
    double* state,
    const double* hist,
    int slot,
    int bar,
    double new_value,
    double period_d,
    int hist_depth
) {
    int period = static_cast<int>(period_d);
    return d_ta_linreg_slope_period(state, hist, slot, bar, new_value, period, hist_depth);
}

// --- Correlation ---
// Pearson correlation between two series over `period` bars.
__device__ double d_ta_correlation(
    const double* hist, int slot_a, int slot_b, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 1 || bar < period - 1) return NAN;
    double sum_a = 0.0, sum_b = 0.0, sum_ab = 0.0, sum_a2 = 0.0, sum_b2 = 0.0;
    for (int i = 0; i < period; i++) {
        double a = hist_load(hist, slot_a, bar, i, hist_depth);
        double b = hist_load(hist, slot_b, bar, i, hist_depth);
        if (isnan(a) || isnan(b)) return NAN;
        sum_a += a; sum_b += b;
        sum_ab += a * b;
        sum_a2 += a * a; sum_b2 += b * b;
    }
    double n = static_cast<double>(period);
    double num = n * sum_ab - sum_a * sum_b;
    double denom = sqrt((n * sum_a2 - sum_a * sum_a) * (n * sum_b2 - sum_b * sum_b));
    return (denom > 0.0) ? num / denom : NAN;
}

// --- CCI (Commodity Channel Index) ---
// CCI = (TP - SMA(TP, period)) / (0.015 * mean_dev)
__device__ double d_ta_cci(
    const double* hist, int slot, int bar, double period_d, int hist_depth
) {
    if (isnan(period_d)) return NAN;
    int period = static_cast<int>(period_d);
    if (period <= 0 || bar < period - 1) return NAN;
    double sma = d_ta_sma(hist, slot, bar, period_d, hist_depth);
    if (isnan(sma)) return NAN;
    double mean_dev = 0.0;
    for (int i = 0; i < period; i++) {
        double v = hist_load(hist, slot, bar, i, hist_depth);
        if (isnan(v)) return NAN;
        mean_dev += fabs(v - sma);
    }
    mean_dev /= static_cast<double>(period);
    double tp = hist_load(hist, slot, bar, 0, hist_depth);
    if (isnan(tp)) return NAN;
    return (mean_dev != 0.0) ? (tp - sma) / (0.015 * mean_dev) : 0.0;
}

// --- MFI (Money Flow Index) ---
// state: [pos_flow_sum, neg_flow_sum, prev_tp, bar_count]
__device__ double d_ta_mfi(
    double* state, double high, double low, double close, double volume, double period_d
) {
    if (isnan(period_d) || isnan(high) || isnan(low) || isnan(close) || isnan(volume)) {
        state[3] += 1.0;
        return NAN;
    }
    int period = static_cast<int>(period_d);
    if (period <= 0) return NAN;
    double tp = (high + low + close) / 3.0;
    double raw_mf = tp * volume;

    if (!isnan(state[2])) {
        double alpha = 1.0 / static_cast<double>(period);
        if (tp > state[2]) {
            state[0] = alpha * raw_mf + (1.0 - alpha) * state[0];
            state[1] = (1.0 - alpha) * state[1];
        } else if (tp < state[2]) {
            state[0] = (1.0 - alpha) * state[0];
            state[1] = alpha * raw_mf + (1.0 - alpha) * state[1];
        } else {
            state[0] = (1.0 - alpha) * state[0];
            state[1] = (1.0 - alpha) * state[1];
        }
    } else {
        state[0] = raw_mf * 0.5;
        state[1] = raw_mf * 0.5;
    }
    state[2] = tp;
    state[3] += 1.0;

    if (state[3] < static_cast<double>(period)) return NAN;
    double denom = state[0] + state[1];
    return (denom > 0.0) ? 100.0 * state[0] / denom : 50.0;
}

// --- OBV (On-Balance Volume) ---
// state: [running_obv, prev_close]
__device__ double d_ta_obv(double* state, double close, double volume) {
    if (isnan(close) || isnan(volume)) return state[0];
    if (isnan(state[0])) {
        state[0] = volume;
        state[1] = close;
        return state[0];
    }
    if (close > state[1]) state[0] += volume;
    else if (close < state[1]) state[0] -= volume;
    state[1] = close;
    return state[0];
}

// --- Keltner Channel ---
// KC middle = EMA(close, period), upper/lower = middle ± mult * ATR(atr_period)
// For simplicity, KC uses SMA + stdev fallback if ATR state unavailable.

// --- TSI (True Strength Index) ---
// state: [ema_pc_fast, ema_pc_slow, ema_apc_fast, ema_apc_slow, prev_close]
__device__ double d_ta_tsi(
    double* state, double close, double long_period_d, double short_period_d
) {
    if (isnan(close) || isnan(long_period_d) || isnan(short_period_d)) return NAN;
    double alpha_long = 2.0 / (long_period_d + 1.0);
    double alpha_short = 2.0 / (short_period_d + 1.0);

    if (isnan(state[4])) {
        state[4] = close;
        return NAN;
    }
    double pc = close - state[4];
    double apc = fabs(pc);
    state[4] = close;

    // Double smoothed: EMA(EMA(pc, long), short)
    if (isnan(state[0])) { state[0] = pc; state[2] = apc; }
    else { state[0] = alpha_long * pc + (1.0 - alpha_long) * state[0];
           state[2] = alpha_long * apc + (1.0 - alpha_long) * state[2]; }

    if (isnan(state[1])) { state[1] = state[0]; state[3] = state[2]; }
    else { state[1] = alpha_short * state[0] + (1.0 - alpha_short) * state[1];
           state[3] = alpha_short * state[2] + (1.0 - alpha_short) * state[3]; }

    return (state[3] != 0.0) ? 100.0 * state[1] / state[3] : 0.0;
}

// --- Supertrend ---
// state: [prev_upper, prev_lower, prev_direction, prev_supertrend, prev_close]
__device__ double d_ta_supertrend(
    double* state, double high, double low, double close, double atr, double factor_d
) {
    if (isnan(high) || isnan(low) || isnan(close) || isnan(atr) || isnan(factor_d)) {
        return isnan(state[3]) ? NAN : state[3];
    }
    double hl2 = (high + low) / 2.0;
    double upper = hl2 + factor_d * atr;
    double lower = hl2 - factor_d * atr;

    // Adjust bands based on previous values
    if (!isnan(state[0])) {
        if (lower > state[1]) { /* keep */ } else if (!isnan(state[4]) && state[4] > state[1]) lower = state[1];
        if (upper < state[0]) { /* keep */ } else if (!isnan(state[4]) && state[4] < state[0]) upper = state[0];
    }

    double direction;
    double supertrend;
    if (isnan(state[2])) {
        // First bar
        direction = -1.0; // start bearish
        supertrend = upper;
    } else {
        double prev_dir = state[2];
        if (prev_dir < 0.0) {
            // Was bearish (supertrend = upper band)
            if (close > state[0]) { direction = 1.0; supertrend = lower; }
            else { direction = -1.0; supertrend = upper; }
        } else {
            // Was bullish (supertrend = lower band)
            if (close < state[1]) { direction = -1.0; supertrend = upper; }
            else { direction = 1.0; supertrend = lower; }
        }
    }

    state[0] = upper;
    state[1] = lower;
    state[2] = direction;
    state[3] = supertrend;
    state[4] = close;
    return supertrend;
}

// --- Supertrend direction (1.0 = bullish, -1.0 = bearish) ---
__device__ double d_ta_supertrend_dir(const double* state) {
    return isnan(state[2]) ? NAN : state[2];
}

// --- DMI Plus ---
// state: [smooth_plus_dm, smooth_minus_dm, smooth_tr, bar_count]
__device__ double d_ta_dmi_plus(
    double* state, double high, double low, double prev_high, double prev_low, double close, double prev_close, double period_d
) {
    if (isnan(period_d) || isnan(high) || isnan(low)) return NAN;
    double alpha = 1.0 / period_d;
    double up_move = high - prev_high;
    double down_move = prev_low - low;
    double plus_dm = (up_move > down_move && up_move > 0.0) ? up_move : 0.0;
    double tr = d_ta_tr(high, low, prev_close);
    if (isnan(tr)) return NAN;

    if (isnan(state[0])) { state[0] = plus_dm; state[2] = tr; }
    else { state[0] = alpha * plus_dm + (1.0 - alpha) * state[0];
           state[2] = alpha * tr + (1.0 - alpha) * state[2]; }
    state[3] += 1.0;
    if (state[3] < period_d) return NAN;
    return (state[2] > 0.0) ? 100.0 * state[0] / state[2] : 0.0;
}

// --- DMI Minus ---
__device__ double d_ta_dmi_minus(
    double* state, double high, double low, double prev_high, double prev_low, double close, double prev_close, double period_d
) {
    if (isnan(period_d) || isnan(high) || isnan(low)) return NAN;
    double alpha = 1.0 / period_d;
    double up_move = high - prev_high;
    double down_move = prev_low - low;
    double minus_dm = (down_move > up_move && down_move > 0.0) ? down_move : 0.0;
    double tr = d_ta_tr(high, low, prev_close);
    if (isnan(tr)) return NAN;

    if (isnan(state[1])) { state[1] = minus_dm; state[2] = tr; }
    else { state[1] = alpha * minus_dm + (1.0 - alpha) * state[1];
           state[2] = alpha * tr + (1.0 - alpha) * state[2]; }
    state[3] += 1.0;
    if (state[3] < period_d) return NAN;
    return (state[2] > 0.0) ? 100.0 * state[1] / state[2] : 0.0;
}

// --- Valuewhen ---
// state: [last_value]
__device__ double d_ta_valuewhen(double* state, double condition, double source) {
    if (d_truthy(condition) && !isnan(source)) {
        state[0] = source;
    }
    return state[0];
}

// Native metric selection
#define NATIVE_METRIC_COUNT 7
#define GPU_METRIC_NET_PROFIT 1
#define GPU_METRIC_TOTAL_RETURN_PCT 1
#define GPU_METRIC_NUM_TRADES 1
#define GPU_METRIC_WIN_RATE 1
#define GPU_METRIC_MAX_DRAWDOWN_PCT 1
#define GPU_METRIC_SHARPE_RATIO 1
#define GPU_METRIC_PROFIT_FACTOR 1
#define GPU_STATE_EQUITY 1
#define GPU_STATE_EXIT_ORDERS 0
#define GPU_STATE_EXIT_ACTIONABLE_FLAGS 0
#define GPU_STATE_EXIT_QTY 0
#define GPU_STATE_EXIT_CHILD_QTY 0
#define GPU_STATE_EXIT_QTY_PERCENT 0
#define GPU_STATE_EXIT_TICK_OFFSETS 0
#define GPU_STATE_GROSS_PROFIT 1
#define GPU_STATE_GROSS_LOSS 1
#define GPU_STATE_LOT_IDS 0
#define GPU_STATE_DIRECTIONAL_ENTRY_TAGS 1
#define ENTRY_TAG_DIRECTIONAL_LONG 3.06899317888774136e72
#define ENTRY_TAG_DIRECTIONAL_SHORT NAN
#define GPU_STATE_OCA_GROUPS 0
#define GPU_STATE_OPEN_PROFIT 0
#define GPU_STATE_PENDING_CLOSE 1
#define GPU_STATE_PENDING_CLOSE_ALL 0
#define GPU_STATE_PENDING_REVERSAL 1
#define GPU_STATE_PRICED_ENTRIES 0
#define GPU_STATE_POSITION_SIZE 0
#define GPU_STATE_POSITION_AVG_PRICE 0
#define GPU_STATE_MARK_TO_MARKET 1
#define GPU_STATE_TOTAL_CLOSED_TRADES 1
#define GPU_STATE_WINNING_TRADES 1
#define GPU_STATE_LOSING_TRADES 0
#define GPU_STATE_MAX_DRAWDOWN 1
#define GPU_STATE_RISK_CONTROLS 0
#define GPU_STATE_SHARPE_RATIO 1
#define GPU_STATE_SIMPLE_DIRECTIONAL_BRACKETS 0
#define GPU_STATE_SIMPLE_DIRECTIONAL_EXIT_SLOTS 0

#define ENTRY_TAG_EMPTY 7.30217672533586721e57
#define ENTRY_TAG_STAR 4.14382415029628837e-80

// ============================================================
// Strategy execution - compact single-position exact code
// ============================================================

#define DIR_FLAT  0
#define DIR_LONG  1
#define DIR_SHORT (-1)

struct NativeStrategyState {
    int open_trades;

    double initial_capital;
    double commission_pct;
    double slippage_ticks;
    double mintick;
    double default_qty;
    int    default_qty_is_pct;
    int    process_orders_on_close;

    double net_profit;
    double gross_profit;
    double gross_loss;
    double open_profit;
    double equity;
    int    total_closed_trades;
    int    winning_trades;
    int    losing_trades;

    int    position_dir;
    double position_qty;
    double position_avg_price;
    double position_entry_tag;
    int    position_pending_close;

    int    pending_entry_dir;
    int    pending_entry_placed_bar;
    double pending_entry_qty;
    double pending_entry_tag;

#if GPU_STATE_MAX_DRAWDOWN
    double peak_equity;
    double max_drawdown;
    double peak_equity_at_max_drawdown;
#endif

#if GPU_STATE_SHARPE_RATIO
    double sum_period_returns_pct;
    double sum_period_returns_sq_pct;
    int    period_return_count;
    double prev_equity;
    long long current_return_month_key;
    long long current_return_next_month_key;
    double current_return_compounded_return;
    int    current_return_has_compounded;
    double risk_free_rate_pct;
#endif
};

__device__ __forceinline__ double calc_commission(
    const NativeStrategyState& s,
    double qty,
    double price
) {
    return qty * price * s.commission_pct / 100.0;
}

__device__ __forceinline__ double apply_slippage(
    const NativeStrategyState& s,
    double price,
    int direction
) {
    return price + static_cast<double>(direction) * s.slippage_ticks * s.mintick;
}

__device__ __forceinline__ bool native_entry_tag_matches(
    double from_entry_tag,
    double entry_tag
) {
    return isnan(from_entry_tag)
        || from_entry_tag == ENTRY_TAG_EMPTY
        || from_entry_tag == ENTRY_TAG_STAR
        || from_entry_tag == entry_tag;
}

__device__ __forceinline__ bool native_entry_selector_matches(
    double from_entry_tag,
    int entry_direction,
    double entry_tag
) {
#if GPU_STATE_LOT_IDS
    (void)entry_direction;
    return native_entry_tag_matches(from_entry_tag, entry_tag);
#elif GPU_STATE_DIRECTIONAL_ENTRY_TAGS
    (void)entry_tag;
    return isnan(from_entry_tag)
        || from_entry_tag == ENTRY_TAG_EMPTY
        || from_entry_tag == ENTRY_TAG_STAR
        || (entry_direction == DIR_LONG && from_entry_tag == ENTRY_TAG_DIRECTIONAL_LONG)
        || (entry_direction == DIR_SHORT && from_entry_tag == ENTRY_TAG_DIRECTIONAL_SHORT);
#else
    (void)from_entry_tag;
    (void)entry_direction;
    (void)entry_tag;
    return true;
#endif
}

__device__ __forceinline__ void native_update_peak_equity(
    NativeStrategyState& s,
    double observed_equity
) {
#if GPU_STATE_MAX_DRAWDOWN
    if (observed_equity > s.peak_equity) {
        s.peak_equity = observed_equity;
    }
#endif
}

__device__ void native_strategy_init(
    NativeStrategyState& s,
    double initial_capital,
    double commission_pct,
    double slippage_ticks,
    double mintick,
    double default_qty,
    int    default_qty_is_pct,
    int    process_orders_on_close,
    double risk_free_rate_pct
) {
    s.open_trades = 0;
    s.initial_capital = initial_capital;
    s.commission_pct = commission_pct;
    s.slippage_ticks = slippage_ticks;
    s.mintick = mintick;
    s.default_qty = default_qty;
    s.default_qty_is_pct = default_qty_is_pct;
    s.process_orders_on_close = process_orders_on_close;

    s.net_profit = 0.0;
    s.gross_profit = 0.0;
    s.gross_loss = 0.0;
    s.open_profit = 0.0;
    s.equity = initial_capital;
    s.total_closed_trades = 0;
    s.winning_trades = 0;
    s.losing_trades = 0;

    s.position_dir = DIR_FLAT;
    s.position_qty = 0.0;
    s.position_avg_price = 0.0;
    s.position_entry_tag = NAN;
    s.position_pending_close = 0;

    s.pending_entry_dir = DIR_FLAT;
    s.pending_entry_placed_bar = -1;
    s.pending_entry_qty = NAN;
    s.pending_entry_tag = NAN;

#if GPU_STATE_MAX_DRAWDOWN
    s.peak_equity = initial_capital;
    s.max_drawdown = 0.0;
    s.peak_equity_at_max_drawdown = initial_capital;
#endif

#if GPU_STATE_SHARPE_RATIO
    s.sum_period_returns_pct = 0.0;
    s.sum_period_returns_sq_pct = 0.0;
    s.period_return_count = 0;
    s.prev_equity = initial_capital;
    s.current_return_month_key = -1;
    s.current_return_next_month_key = -1;
    s.current_return_compounded_return = 1.0;
    s.current_return_has_compounded = 0;
    s.risk_free_rate_pct = risk_free_rate_pct;
#else
    (void)risk_free_rate_pct;
#endif
}

__device__ __forceinline__ double resolve_entry_qty(
    const NativeStrategyState& s,
    double qty,
    double market_price,
    double limit_price,
    double stop_price
) {
    if (!isnan(qty) && qty > 0.0) {
        return qty;
    }
    if (!s.default_qty_is_pct) {
        return s.default_qty;
    }

    double price_for_qty = !isnan(limit_price)
        ? limit_price
        : (!isnan(stop_price) ? stop_price : market_price);
    if (!(price_for_qty > 0.0)) {
        return 0.0;
    }
    if (s.mintick > 0.0) {
        price_for_qty = round(price_for_qty / s.mintick) * s.mintick;
    }
    if (!(price_for_qty > 0.0)) {
        return 0.0;
    }

    double equity_for_qty = s.initial_capital + s.net_profit;
    if (s.position_dir != DIR_FLAT && s.position_qty > 1e-14 && s.position_avg_price > 0.0) {
        double pnl = (s.position_dir == DIR_LONG)
            ? (price_for_qty - s.position_avg_price) * s.position_qty
            : (s.position_avg_price - price_for_qty) * s.position_qty;
        equity_for_qty += pnl;
    }
    if (!(equity_for_qty > 0.0)) {
        return 0.0;
    }
    return equity_for_qty * s.default_qty / 100.0 / price_for_qty;
}

__device__ __forceinline__ void native_clear_pending_entry(NativeStrategyState& s) {
    s.pending_entry_dir = DIR_FLAT;
    s.pending_entry_placed_bar = -1;
    s.pending_entry_qty = NAN;
    s.pending_entry_tag = NAN;
}

__device__ __forceinline__ void native_refresh_position_state(
    NativeStrategyState& s,
    double mark_price
) {
    if (s.position_dir != DIR_FLAT && s.position_qty > 1e-14) {
        s.open_profit = static_cast<double>(s.position_dir)
            * s.position_qty * (mark_price - s.position_avg_price);
    } else {
        s.open_profit = 0.0;
    }
    s.equity = s.initial_capital + s.net_profit + s.open_profit;
}

__device__ __forceinline__ void native_close_active_position(
    NativeStrategyState& s,
    double fill_price
) {
    if (s.position_dir == DIR_FLAT || !(s.position_qty > 1e-14)) {
        return;
    }

    double pnl = static_cast<double>(s.position_dir)
        * s.position_qty * (fill_price - s.position_avg_price);
    double comm = calc_commission(s, s.position_qty, s.position_avg_price)
        + calc_commission(s, s.position_qty, fill_price);
    pnl -= comm;

    s.net_profit += pnl;
    if (pnl > 0.0) {
        s.gross_profit += pnl;
        s.winning_trades++;
    } else {
        s.gross_loss += fabs(pnl);
        s.losing_trades++;
    }
    s.total_closed_trades++;

    s.position_dir = DIR_FLAT;
    s.position_qty = 0.0;
    s.position_avg_price = 0.0;
    s.position_entry_tag = NAN;
    s.position_pending_close = 0;
    s.open_trades = 0;
    s.open_profit = 0.0;
    s.equity = s.initial_capital + s.net_profit;
}

__device__ void native_strategy_entry(
    NativeStrategyState& s,
    int current_bar,
    double calc_price,
    double entry_tag,
    int direction,
    double qty,
    double limit_price,
    double stop_price,
    double oca_name,
    int oca_type
) {
    (void)oca_name;
    (void)oca_type;
    double resolved_qty = resolve_entry_qty(s, qty, calc_price, limit_price, stop_price);
    if (!(resolved_qty > 0.0) || direction == DIR_FLAT) {
        return;
    }

    if (s.position_dir == direction && s.position_qty > 1e-14) {
        return;
    }

    if (s.pending_entry_dir != DIR_FLAT) {
        return;
    }

    if (s.position_dir != DIR_FLAT && s.position_dir != direction) {
        s.position_pending_close = 1;
    }

    s.pending_entry_dir = direction;
    s.pending_entry_placed_bar = current_bar;
    s.pending_entry_qty = resolved_qty;
    s.pending_entry_tag = entry_tag;
}

__device__ void native_strategy_close(
    NativeStrategyState& s,
    double from_entry_tag
) {
    if (s.position_dir == DIR_FLAT || !(s.position_qty > 1e-14)) {
        return;
    }
    if (native_entry_selector_matches(from_entry_tag, s.position_dir, s.position_entry_tag)) {
        s.position_pending_close = 1;
    }
}

__device__ void native_observe_intrabar_drawdown(
    NativeStrategyState& s,
    int current_bar,
    double bar_high,
    double bar_low
) {
    (void)current_bar;
#if GPU_STATE_MAX_DRAWDOWN
    if (s.position_dir == DIR_FLAT || !(s.position_qty > 1e-14)) {
        return;
    }

    double worst_price = (s.position_dir == DIR_LONG) ? bar_low : bar_high;
    double worst_profit = static_cast<double>(s.position_dir)
        * s.position_qty * (worst_price - s.position_avg_price);
    if (worst_profit > 0.0) {
        worst_profit = 0.0;
    }
    double equity_baseline = s.initial_capital + s.net_profit;
    double equity_low = equity_baseline + worst_profit;
    double dd = (s.peak_equity - equity_low > 0.0) ? (s.peak_equity - equity_low) : 0.0;
    if (dd > s.max_drawdown) {
        s.max_drawdown = dd;
        s.peak_equity_at_max_drawdown = s.peak_equity;
    }
#endif
}

__device__ void native_process_entries(
    NativeStrategyState& s,
    int current_bar,
    double bar_open,
    double bar_high,
    double bar_low,
    double bar_close,
    int allow_same_bar_market_fill
) {
    (void)bar_high;
    (void)bar_low;

    if (s.position_dir != DIR_FLAT && s.position_pending_close) {
        double market_close_base = allow_same_bar_market_fill ? bar_close : bar_open;
        double fill = apply_slippage(s, market_close_base, -s.position_dir);
        native_close_active_position(s, fill);
    }

    if (s.pending_entry_dir == DIR_FLAT || !(s.pending_entry_qty > 1e-14)) {
        return;
    }
    if (s.position_dir != DIR_FLAT) {
        return;
    }

    bool placed_this_bar = s.pending_entry_placed_bar == current_bar;
    if (placed_this_bar && !allow_same_bar_market_fill) {
        return;
    }

    double fill_base = (placed_this_bar && allow_same_bar_market_fill) ? bar_close : bar_open;
    double fill_price = apply_slippage(s, fill_base, s.pending_entry_dir);

    s.position_dir = s.pending_entry_dir;
    s.position_qty = s.pending_entry_qty;
    s.position_avg_price = fill_price;
    s.position_entry_tag = s.pending_entry_tag;
    s.position_pending_close = 0;
    s.open_trades = 1;
    native_clear_pending_entry(s);
}

#if GPU_STATE_SHARPE_RATIO
__device__ __forceinline__ long long native_next_month_boundary_utc(long long month_key) {
    const long long DAY_MS = 86400000LL;
    return gpu_time_align_month_utc(month_key + 32LL * DAY_MS, 1);
}
#endif

__device__ void native_update_bar_close_state(
    NativeStrategyState& s,
    int current_bar,
    double bar_close,
    double bar_high,
    double bar_low,
    long long bar_time
) {
    (void)current_bar;
    (void)bar_high;
    (void)bar_low;

    native_update_peak_equity(s, s.initial_capital + s.net_profit);
    native_refresh_position_state(s, bar_close);

#if GPU_STATE_SHARPE_RATIO
    if (s.prev_equity > 0.0) {
        if (s.current_return_month_key < 0) {
            s.current_return_month_key = gpu_time_align_month_utc(bar_time, 1);
            s.current_return_next_month_key =
                native_next_month_boundary_utc(s.current_return_month_key);
        } else if (s.current_return_next_month_key >= 0
            && bar_time >= s.current_return_next_month_key) {
            long long month_key = gpu_time_align_month_utc(bar_time, 1);
            s.current_return_next_month_key = native_next_month_boundary_utc(month_key);
            if (s.current_return_month_key >= 0
                && s.current_return_has_compounded
                && month_key != s.current_return_month_key) {
                double period_return_pct = (s.current_return_compounded_return - 1.0) * 100.0;
                s.sum_period_returns_pct += period_return_pct;
                s.sum_period_returns_sq_pct += period_return_pct * period_return_pct;
                s.period_return_count++;
                s.current_return_compounded_return = 1.0;
                s.current_return_has_compounded = 0;
            }
            s.current_return_month_key = month_key;
        }
        double bar_ret = (s.equity - s.prev_equity) / s.prev_equity;
        s.current_return_compounded_return *= 1.0 + bar_ret;
        s.current_return_has_compounded = 1;
    }
    s.prev_equity = s.equity;
#endif
}

__device__ void native_write_metrics(const NativeStrategyState& s, double* out) {
    int metric_idx = 0;
#if GPU_METRIC_NET_PROFIT
    out[metric_idx++] = s.net_profit;
#endif
#if GPU_METRIC_TOTAL_RETURN_PCT
    out[metric_idx++] = (s.initial_capital > 0.0)
        ? s.net_profit / s.initial_capital * 100.0 : 0.0;
#endif
#if GPU_METRIC_NUM_TRADES
    out[metric_idx++] = static_cast<double>(s.total_closed_trades);
#endif
#if GPU_METRIC_WIN_RATE
    out[metric_idx++] = (s.total_closed_trades > 0)
        ? static_cast<double>(s.winning_trades) / static_cast<double>(s.total_closed_trades) * 100.0
        : 0.0;
#endif
#if GPU_METRIC_MAX_DRAWDOWN_PCT
    out[metric_idx++] = (s.peak_equity_at_max_drawdown > 0.0)
        ? s.max_drawdown / s.peak_equity_at_max_drawdown * 100.0 : 0.0;
#endif
#if GPU_METRIC_SHARPE_RATIO
    double sum_returns = s.sum_period_returns_pct;
    double sum_returns_sq = s.sum_period_returns_sq_pct;
    int return_count = s.period_return_count;
    if (s.current_return_has_compounded) {
        double pending_period_return_pct = (s.current_return_compounded_return - 1.0) * 100.0;
        sum_returns += pending_period_return_pct;
        sum_returns_sq += pending_period_return_pct * pending_period_return_pct;
        return_count++;
    }
    if (return_count > 1) {
        double n = static_cast<double>(return_count);
        double mean = sum_returns / n;
        double var  = sum_returns_sq / n - mean * mean;
        double sd   = (var > 0.0) ? sqrt(var) : 0.0;
        double benchmark = s.risk_free_rate_pct / 12.0;
        out[metric_idx++] = (sd > 0.0) ? (mean - benchmark) / sd : 0.0;
    } else {
        out[metric_idx++] = 0.0;
    }
#endif
#if GPU_METRIC_PROFIT_FACTOR
    out[metric_idx++] = (s.gross_loss > 1e-10)
        ? s.gross_profit / s.gross_loss
        : INFINITY;
#endif
}
// ============================================================
// Kernel constants
// ============================================================
#define NUM_REGS      12
#define NUM_VARS      4
#define HIST_DEPTH    21
#define HIST_SLOTS    3
#define HIST_TOTAL    25
#define TA_STATE_SLOTS 2
#define TA_STATE_DOUBLES 6
#define NUM_PARAMS    2

// Per-slot history layout (depth, offset)
#define HIST_DEPTH_0 2
#define HIST_OFF_0   0
#define HIST_DEPTH_1 21
#define HIST_OFF_1   2
#define HIST_DEPTH_2 2
#define HIST_OFF_2   23

// Per-slot history access macros
#define HIST_LOAD_0(bar, off) hist[HIST_OFF_0 + ((bar - (off)) % HIST_DEPTH_0)]
#define HIST_STORE_0(bar, val) hist[HIST_OFF_0 + ((bar) % HIST_DEPTH_0)] = (val)
#define HIST_LOAD_1(bar, off) hist[HIST_OFF_1 + ((bar - (off)) % HIST_DEPTH_1)]
#define HIST_STORE_1(bar, val) hist[HIST_OFF_1 + ((bar) % HIST_DEPTH_1)] = (val)
#define HIST_LOAD_2(bar, off) hist[HIST_OFF_2 + ((bar - (off)) % HIST_DEPTH_2)]
#define HIST_STORE_2(bar, val) hist[HIST_OFF_2 + ((bar) % HIST_DEPTH_2)] = (val)

#define MAX_THREADS_PER_BLOCK 256

extern "C" __global__ void __launch_bounds__(MAX_THREADS_PER_BLOCK) native_backtest_kernel(
    // OHLCV data (num_bars each)
    const double* __restrict__ g_open,
    const double* __restrict__ g_high,
    const double* __restrict__ g_low,
    const double* __restrict__ g_close,
    const double* __restrict__ g_volume,
    const long long* __restrict__ g_time,
    int num_bars,
    // Optimizer parameters: [num_configs x num_params]
    const double* __restrict__ g_params,
    int num_configs,
    // Output metrics: [num_configs x NATIVE_METRIC_COUNT]
    double* __restrict__ g_metrics
) {
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    if (tid >= num_configs) return;

    // Registers - native doubles
    double _r0 = NAN;
    double _r1 = NAN;
    double _r2 = NAN;
    double _r3 = NAN;
    double _r4 = NAN;
    double _r5 = NAN;
    double _r6 = NAN;
    double _r7 = NAN;
    double _r8 = NAN;
    double _r9 = NAN;
    double _r10 = NAN;
    double _r11 = NAN;

    // Register aliases (12 compact regs)
    #define r0 _r0
    #define r4 _r10
    #define r5 _r1
    #define r9 _r11
    #define r10 _r2
    #define r13 _r3
    #define r15 _r4
    #define r16 _r5
    #define r19 _r6
    #define r21 _r7
    #define r54 _r8
    #define r64 _r9

    // Variables
    double _v0 = NAN;
    double _v1 = NAN;
    double _v2 = NAN;
    double _v3 = NAN;

    // Variable aliases (4 vars)
    #define v0 _v0
    #define v1 _v1
    #define v2 _v2
    #define v3 _v3

    // Series history buffer (25 doubles total vs 63 uniform)
    double hist[HIST_TOTAL];

    // TA persistent state (exact double footprint)
    double ta_state[TA_STATE_DOUBLES];

    // Strategy state
    NativeStrategyState strat;
    fill_nan(hist, HIST_TOTAL);
    fill_nan(ta_state, TA_STATE_DOUBLES);
    native_strategy_init(strat, 1.00000000000000000e4, 0.00000000000000000e0, 0.0, 1.00000000000000002e-2, 1.00000000000000000e0, 0, 0, 2.00000000000000000e0);

    // Load optimizer parameters for this config
    const double* my_params = &g_params[tid * NUM_PARAMS];
    r0 = my_params[0]; /* input_0 */
    r5 = my_params[1]; /* input_1 */


    // ===== Bar loop =====
    for (int bar = 0; bar < num_bars; bar++) {
        // OHLCV cached in registers
        const double _o = g_open[bar];
        const double _h = g_high[bar];
        const double _l = g_low[bar];
        const double _c = g_close[bar];
        const long long _t = g_time[bar];
        const double _prev_c = (bar > 0) ? HIST_LOAD_1(bar, 1) : NAN;
        const double _prev_hist_0 = (bar > 0) ? HIST_LOAD_0(bar, 1) : NAN;
        const double _prev_hist_2 = (bar > 0) ? HIST_LOAD_2(bar, 1) : NAN;

        // Observe intrabar drawdown before any bar-open order processing.
        native_observe_intrabar_drawdown(strat, bar, _h, _l);

        // Process pending orders at bar open
        if (bar > 0) {
            native_process_entries(strat, bar, _o, _h, _l, _c, 0);
            native_refresh_position_state(strat, _o);
        }

        // --- Instruction stream (27 live / 80 total) ---
    L_0:
    /* input вЂ” resolved at launch */
    r4 = r0;
    /* input вЂ” resolved at launch */
    r9 = r5;
    r13 = _c;
        HIST_STORE_1(bar, r13);
    { double _oldest = hist_load(hist, HIST_OFF_1, bar, static_cast<int>(r4), HIST_DEPTH_1);
      r10 = d_ta_sma_running(&ta_state[0], r13, _oldest, r4, bar); }
        HIST_STORE_0(bar, r10);
    r15 = r10;
        HIST_STORE_0(bar, r15);
    v2 = r15;
    r19 = _c;
    { double _oldest = hist_load(hist, HIST_OFF_1, bar, static_cast<int>(r9), HIST_DEPTH_1);
      r16 = d_ta_sma_running(&ta_state[3], r19, _oldest, r9, bar); }
        HIST_STORE_2(bar, r16);
    r21 = r16;
        HIST_STORE_2(bar, r21);
    v3 = r21;
        HIST_STORE_0(bar, r15);
        HIST_STORE_2(bar, r21);
    r54 = d_ta_crossover(r15, r21, _prev_hist_0, _prev_hist_2);
    if (!f_truthy(r54)) goto L_72;
    native_strategy_entry(strat, bar, _c, 3.06899317888774136e72 /* str: "Long" */, d_to_int(1.0), NAN, NAN, NAN, NAN, 0);
    L_72:
        HIST_STORE_0(bar, v2);
        HIST_STORE_2(bar, v3);
    r64 = d_ta_crossunder(v2, v3, _prev_hist_0, _prev_hist_2);
    if (!f_truthy(r64)) goto L_80;
    native_strategy_close(strat, 3.06899317888774136e72 /* str: "Long" */);
    L_80:
        ; /* exit label */

        // Update position/equity at bar close
        native_update_bar_close_state(strat, bar, _c, _h, _l, _t);
        // Snapshot series-register history (CPU parity)
        HIST_STORE_0(bar, r10);
        HIST_STORE_1(bar, _c);
        HIST_STORE_2(bar, r16);

    } // end bar loop

    // Write output metrics
    native_write_metrics(strat, &g_metrics[tid * NATIVE_METRIC_COUNT]);
    // Undefine register aliases
    #undef r0
    #undef r4
    #undef r5
    #undef r9
    #undef r10
    #undef r13
    #undef r15
    #undef r16
    #undef r19
    #undef r21
    #undef r54
    #undef r64
} // end kernel
