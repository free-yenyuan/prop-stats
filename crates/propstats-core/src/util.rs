//! Shared small helpers: ids, local timestamps/dates, exact split math.

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static ID_COUNTER: AtomicU64 = AtomicU64::new(0);

pub fn new_id(prefix: &str) -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let counter = ID_COUNTER.fetch_add(1, Ordering::Relaxed) & 0xffff;
    format!("{prefix}_{millis:013x}_{counter:04x}")
}

pub fn now_iso() -> String {
    chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

pub fn today_iso() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

pub fn is_leap_year(y: i64) -> bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

pub fn days_in_month(y: i64, m: i64) -> i64 {
    match m {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap_year(y) {
                29
            } else {
                28
            }
        }
        _ => 0,
    }
}

/// Validate strict `YYYY-MM-DD`.
pub fn validate_date(raw: &str) -> Result<String, String> {
    let s = raw.trim();
    let bytes = s.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return Err(format!("日期格式应为 YYYY-MM-DD：{raw}"));
    }
    let y: i64 = s[0..4].parse().map_err(|_| format!("日期格式应为 YYYY-MM-DD：{raw}"))?;
    let m: i64 = s[5..7].parse().map_err(|_| format!("日期格式应为 YYYY-MM-DD：{raw}"))?;
    let d: i64 = s[8..10].parse().map_err(|_| format!("日期格式应为 YYYY-MM-DD：{raw}"))?;
    if !(1..=12).contains(&m) || d < 1 || d > days_in_month(y, m) {
        return Err(format!("无效日期：{raw}"));
    }
    Ok(s.to_string())
}

pub fn normalize_optional_date(raw: Option<String>, field: &str) -> Result<Option<String>, String> {
    match raw {
        None => Ok(None),
        Some(s) if s.trim().is_empty() => Ok(None),
        Some(s) => validate_date(&s).map(Some).map_err(|e| format!("{field}：{e}")),
    }
}

/// Round half away from zero: sign * ((abs(pre) * bps + 5000) / 10000).
pub fn apply_split(pre_split_cents: i64, split_bps: i64) -> i64 {
    let n = pre_split_cents as i128 * split_bps as i128;
    let negative = n < 0;
    let abs = if negative { -n } else { n };
    let rounded = (abs + 5000) / 10000;
    let out = if negative { -rounded } else { rounded };
    out as i64
}

/// Round numerator / denominator half away from zero. Denom must be > 0.
pub fn round_div_half_away(numer: i128, denom: i128) -> i64 {
    if denom == 0 {
        return 0;
    }
    let negative = (numer < 0) ^ (denom < 0);
    let n = numer.abs();
    let d = denom.abs();
    // floor((2n + d) / 2d) is round-half-up on absolute value.
    let rounded = (2 * n + d) / (2 * d);
    (if negative { -rounded } else { rounded }) as i64
}

pub fn validate_bps(bps: i64) -> Result<(), String> {
    if !(0..=10000).contains(&bps) {
        return Err(format!("分成比例必须在 0–10000 bps（0%–100%）之间：{bps}"));
    }
    Ok(())
}

pub fn validate_non_negative_cents(cents: i64, field: &str) -> Result<(), String> {
    if cents < 0 {
        return Err(format!("{field}不能为负数"));
    }
    Ok(())
}
