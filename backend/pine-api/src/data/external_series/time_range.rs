use super::*;

pub(in crate::data) fn normalize_time_range(start_time: i64, end_time: i64) -> (i64, i64) {
    let now_sec = Utc::now().timestamp();
    let mut start_sec = if start_time > 0 {
        start_time / 1000
    } else {
        now_sec.saturating_sub(10 * 365 * 86_400)
    };
    let mut end_sec = if end_time > 0 {
        end_time / 1000
    } else {
        now_sec
    };
    if start_sec >= end_sec {
        std::mem::swap(&mut start_sec, &mut end_sec);
    }
    (start_sec, end_sec.max(start_sec + 1))
}

pub(in crate::data) fn time_in_range(value: i64, start_time: i64, end_time: i64) -> bool {
    if start_time > 0 && value < start_time {
        return false;
    }
    if end_time > 0 && value > end_time {
        return false;
    }
    true
}
