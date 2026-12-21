//! Tradovate CSV parsing helpers (Performance + Cash History).

use crate::models::ReportType;
use crate::util::{days_in_month, validate_date};
use sha2::{Digest, Sha256};
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct PerfRow {
    pub symbol: String,
    pub qty: i64,
    pub buy_fill_id: String,
    pub sell_fill_id: String,
    pub buy_price: String,
    pub sell_price: String,
    pub pnl_cents: i64,
    pub bought_at: String,
    pub sold_at: String,
    pub exit_at: String,
    pub duration_sec: i64,
}

#[derive(Debug, Clone)]
pub struct CashRawRow {
    pub account_external: String,
    pub external_id: String,
    pub occurred_at: String,
    pub trade_date: String,
    pub delta_cents: i64,
    pub amount_cents: i64,
    pub raw_type: String,
    pub currency: String,
    pub contract: String,
}

#[derive(Debug)]
pub enum ParsedReport {
    Unrecognized {
        file_hash: String,
        errors: Vec<String>,
    },
    Performance {
        file_hash: String,
        rows: Vec<Result<PerfRow, String>>,
        row_count: i64,
    },
    CashHistory {
        file_hash: String,
        rows: Vec<Result<CashRawRow, String>>,
        row_count: i64,
    },
}

pub fn file_hash(content: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(content.as_bytes());
    let digest = hasher.finalize();
    let mut out = String::with_capacity(64);
    for b in digest {
        out.push_str(&format!("{b:02x}"));
    }
    out
}

/// RFC-4180-ish CSV parser: handles BOM, CRLF, quoted commas, escaped quotes
/// and quoted newlines. Blank rows are dropped.
pub fn parse_csv(content: &str) -> Vec<Vec<String>> {
    let s = content.strip_prefix('\u{feff}').unwrap_or(content);
    let mut rows: Vec<Vec<String>> = Vec::new();
    let mut row: Vec<String> = Vec::new();
    let mut field = String::new();
    let mut in_quotes = false;
    let mut chars = s.chars().peekable();
    let mut field_started = false;

    while let Some(c) = chars.next() {
        if in_quotes {
            if c == '"' {
                if chars.peek() == Some(&'"') {
                    chars.next();
                    field.push('"');
                } else {
                    in_quotes = false;
                }
            } else {
                field.push(c);
            }
            field_started = true;
            continue;
        }
        match c {
            '"' if field.is_empty() && !field_started => {
                in_quotes = true;
                field_started = true;
            }
            ',' => {
                row.push(std::mem::take(&mut field));
                field_started = false;
            }
            '\r' => {
                // Ignore CR; the following LF (or bare CR) ends the row.
                if chars.peek() != Some(&'\n') {
                    row.push(std::mem::take(&mut field));
                    rows.push(std::mem::take(&mut row));
                    field_started = false;
                }
            }
            '\n' => {
                row.push(std::mem::take(&mut field));
                rows.push(std::mem::take(&mut row));
                field_started = false;
            }
            _ => {
                field.push(c);
                field_started = true;
            }
        }
    }
    if field_started || !field.is_empty() || !row.is_empty() {
        row.push(field);
        rows.push(row);
    }
    rows.into_iter()
        .filter(|r| r.iter().any(|f| !f.trim().is_empty()))
        .collect()
}

const PERF_COLUMNS: &[&str] = &[
    "symbol",
    "_priceFormat",
    "_priceFormatType",
    "_tickSize",
    "buyFillId",
    "sellFillId",
    "qty",
    "buyPrice",
    "sellPrice",
    "pnl",
    "boughtTimestamp",
    "soldTimestamp",
    "duration",
];

const CASH_COLUMNS: &[&str] = &[
    "Account",
    "Transaction ID",
    "Timestamp",
    "Date",
    "Delta",
    "Amount",
    "Cash Change Type",
    "Currency",
    "Contract",
];

fn header_map(header: &[String]) -> HashMap<String, usize> {
    let mut map = HashMap::new();
    for (i, h) in header.iter().enumerate() {
        let key = h.trim().trim_start_matches('\u{feff}').trim().to_string();
        map.entry(key).or_insert(i);
    }
    map
}

pub fn parse_report(content: &str) -> ParsedReport {
    let hash = file_hash(content);
    let rows = parse_csv(content);
    if rows.is_empty() {
        return ParsedReport::Unrecognized {
            file_hash: hash,
            errors: vec!["文件为空，无法识别报表类型".to_string()],
        };
    }
    let header = &rows[0];
    let map = header_map(header);
    let is_perf = PERF_COLUMNS.iter().all(|c| map.contains_key(*c));
    let is_cash = CASH_COLUMNS.iter().all(|c| map.contains_key(*c));

    if is_cash && !is_perf {
        let data = &rows[1..];
        let row_count = data.len() as i64;
        let mut parsed = Vec::with_capacity(data.len());
        for (idx, r) in data.iter().enumerate() {
            parsed.push(parse_cash_row(r, &map).map_err(|e| format!("第 {} 行：{e}", idx + 2)));
        }
        return ParsedReport::CashHistory {
            file_hash: hash,
            rows: parsed,
            row_count,
        };
    }
    if is_perf && !is_cash {
        let data = &rows[1..];
        let row_count = data.len() as i64;
        let mut parsed = Vec::with_capacity(data.len());
        for (idx, r) in data.iter().enumerate() {
            parsed.push(parse_perf_row(r, &map).map_err(|e| format!("第 {} 行：{e}", idx + 2)));
        }
        return ParsedReport::Performance {
            file_hash: hash,
            rows: parsed,
            row_count,
        };
    }
    ParsedReport::Unrecognized {
        file_hash: hash,
        errors: vec![
            "无法识别文件格式：表头必须匹配 Tradovate Performance 或 Cash History 报表".to_string(),
        ],
    }
}

fn field<'a>(row: &'a [String], map: &HashMap<String, usize>, name: &str) -> &'a str {
    map.get(name)
        .and_then(|i| row.get(*i))
        .map(|s| s.trim())
        .unwrap_or("")
}

fn parse_perf_row(row: &[String], map: &HashMap<String, usize>) -> Result<PerfRow, String> {
    let symbol = field(row, map, "symbol").to_string();
    if symbol.is_empty() {
        return Err("symbol 为空".to_string());
    }
    let buy_fill_id = field(row, map, "buyFillId").to_string();
    let sell_fill_id = field(row, map, "sellFillId").to_string();
    if buy_fill_id.is_empty() || sell_fill_id.is_empty() {
        return Err("buyFillId / sellFillId 为空".to_string());
    }
    let qty_s = field(row, map, "qty");
    let qty: i64 = qty_s
        .parse()
        .map_err(|_| format!("无法解析 qty：{qty_s}"))?;
    let buy_price = field(row, map, "buyPrice").to_string();
    let sell_price = field(row, map, "sellPrice").to_string();
    let pnl_s = field(row, map, "pnl");
    let pnl_cents = parse_money_cents(pnl_s)
        .ok_or_else(|| format!("无法解析 pnl：{pnl_s}"))?;
    let bought_s = field(row, map, "boughtTimestamp");
    let sold_s = field(row, map, "soldTimestamp");
    let bought_at = parse_tradovate_timestamp(bought_s)
        .ok_or_else(|| format!("无法解析 boughtTimestamp：{bought_s}"))?;
    let sold_at = parse_tradovate_timestamp(sold_s)
        .ok_or_else(|| format!("无法解析 soldTimestamp：{sold_s}"))?;
    let exit_at = if bought_at >= sold_at {
        bought_at.clone()
    } else {
        sold_at.clone()
    };
    let dur_s = field(row, map, "duration");
    let duration_sec =
        parse_duration_sec(dur_s).ok_or_else(|| format!("无法解析 duration：{dur_s}"))?;
    Ok(PerfRow {
        symbol,
        qty,
        buy_fill_id,
        sell_fill_id,
        buy_price,
        sell_price,
        pnl_cents,
        bought_at,
        sold_at,
        exit_at,
        duration_sec,
    })
}

fn parse_cash_row(row: &[String], map: &HashMap<String, usize>) -> Result<CashRawRow, String> {
    let account_external = field(row, map, "Account").to_string();
    if account_external.is_empty() {
        return Err("Account 为空".to_string());
    }
    let external_id = field(row, map, "Transaction ID").to_string();
    if external_id.is_empty() {
        return Err("Transaction ID 为空".to_string());
    }
    let ts_s = field(row, map, "Timestamp");
    let occurred_at = parse_tradovate_timestamp(ts_s)
        .ok_or_else(|| format!("无法解析 Timestamp：{ts_s}"))?;
    let date_s = field(row, map, "Date");
    let trade_date = validate_date(date_s).map_err(|e| format!("Date 无效：{e}"))?;
    let delta_s = field(row, map, "Delta");
    let delta_cents = parse_money_cents(delta_s)
        .ok_or_else(|| format!("无法解析 Delta：{delta_s}"))?;
    let amount_s = field(row, map, "Amount");
    let amount_cents = parse_money_cents(amount_s)
        .ok_or_else(|| format!("无法解析 Amount：{amount_s}"))?;
    let raw_type = field(row, map, "Cash Change Type").to_string();
    if raw_type.is_empty() {
        return Err("Cash Change Type 为空".to_string());
    }
    let currency = field(row, map, "Currency").to_string();
    if !currency.eq_ignore_ascii_case("USD") {
        return Err(format!("仅支持 USD 账户，发现币种：{currency}"));
    }
    let contract = field(row, map, "Contract").to_string();
    Ok(CashRawRow {
        account_external,
        external_id,
        occurred_at,
        trade_date,
        delta_cents,
        amount_cents,
        raw_type,
        currency: "USD".to_string(),
        contract,
    })
}

/// Parse "$62.50", "$(37.50)", "($37.50)", "-1.55", "50,000.00" into cents.
pub fn parse_money_cents(input: &str) -> Option<i64> {
    let mut s: String = input
        .trim()
        .chars()
        .filter(|c| !matches!(c, '$' | ',' | ' ' | '\t'))
        .collect();
    if s.is_empty() {
        return None;
    }
    // Normalize unicode minus just in case.
    s = s.replace('\u{2212}', "-");
    let mut negative = false;
    if s.starts_with('(') && s.ends_with(')') {
        negative = true;
        s = s[1..s.len() - 1].to_string();
    }
    if s.starts_with('-') {
        negative = !negative;
        s = s[1..].to_string();
    } else if s.starts_with('+') {
        s = s[1..].to_string();
    }
    if s.starts_with('(') && s.ends_with(')') {
        negative = !negative;
        s = s[1..s.len() - 1].to_string();
    }
    if s.is_empty() {
        return None;
    }
    let (whole_s, frac_s) = match s.split_once('.') {
        Some((w, f)) => (w, f),
        None => (s.as_str(), ""),
    };
    if frac_s.len() > 2 || !frac_s.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    if whole_s.is_empty() && frac_s.is_empty() {
        return None;
    }
    if !whole_s.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let whole: i128 = if whole_s.is_empty() {
        0
    } else {
        whole_s.parse().ok()?
    };
    let frac: i128 = if frac_s.is_empty() {
        0
    } else if frac_s.len() == 1 {
        frac_s.parse::<i128>().ok()? * 10
    } else {
        frac_s.parse::<i128>().ok()?
    };
    let cents = whole.checked_mul(100)?.checked_add(frac)?;
    let signed = if negative { -cents } else { cents };
    i64::try_from(signed).ok()
}

/// Parse `MM/DD/YYYY HH:mm:ss` into ISO local `YYYY-MM-DDTHH:mm:ss`.
pub fn parse_tradovate_timestamp(input: &str) -> Option<String> {
    let s = input.trim();
    let mut parts = s.split_whitespace();
    let date_part = parts.next()?;
    let time_part = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let d: Vec<&str> = date_part.split('/').collect();
    if d.len() != 3 {
        return None;
    }
    let month: i64 = d[0].parse().ok()?;
    let day: i64 = d[1].parse().ok()?;
    let year: i64 = d[2].parse().ok()?;
    if !(1..=12).contains(&month) || day < 1 || day > days_in_month(year, month) {
        return None;
    }
    let t: Vec<&str> = time_part.split(':').collect();
    if t.len() != 3 {
        return None;
    }
    let hour: i64 = t[0].parse().ok()?;
    let minute: i64 = t[1].parse().ok()?;
    let second: i64 = t[2].parse().ok()?;
    if !(0..=23).contains(&hour) || !(0..=59).contains(&minute) || !(0..=59).contains(&second) {
        return None;
    }
    Some(format!(
        "{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}"
    ))
}

/// Parse `3min 48sec`, `45sec`, `1h 1min 57sec`, `2min ` -> seconds.
pub fn parse_duration_sec(input: &str) -> Option<i64> {
    let s = input.trim();
    if s.is_empty() {
        return Some(0);
    }
    let mut total: i64 = 0;
    let mut chars = s.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }
        if !c.is_ascii_digit() {
            return None;
        }
        let mut num = String::new();
        while let Some(&d) = chars.peek() {
            if d.is_ascii_digit() {
                num.push(d);
                chars.next();
            } else {
                break;
            }
        }
        while let Some(&w) = chars.peek() {
            if w.is_whitespace() {
                chars.next();
            } else {
                break;
            }
        }
        let mut unit = String::new();
        while let Some(&u) = chars.peek() {
            if u.is_ascii_alphabetic() {
                unit.push(u);
                chars.next();
            } else {
                break;
            }
        }
        let value: i64 = num.parse().ok()?;
        let unit_l = unit.to_ascii_lowercase();
        let mult = if unit_l.starts_with('h') {
            3600
        } else if unit_l.starts_with('m') {
            60
        } else if unit_l.starts_with('s') {
            1
        } else {
            return None;
        };
        total = total.checked_add(value.checked_mul(mult)?)?;
    }
    Some(total)
}

pub fn report_type_label(rt: ReportType) -> &'static str {
    match rt {
        ReportType::Performance => "Performance",
        ReportType::CashHistory => "Cash History",
    }
}
