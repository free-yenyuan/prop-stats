//! Tradovate import parsing, preview planning, commit and rollback.

use crate::csv::{
    file_hash, parse_report, CashRawRow, ParsedReport, PerfRow,
};
use crate::db::SCHEMA_VERSION;
use crate::models::*;
use crate::util::{new_id, normalize_optional_date, today_iso, validate_bps};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{BTreeMap, HashMap, HashSet};

/* ----------------------------- internal structures ----------------------------- */

#[derive(Debug, Clone)]
#[allow(dead_code)]
struct AccountInfo {
    name: String,
    firm_id: String,
    account_type_id: Option<String>,
}

#[derive(Debug, Clone)]
enum ExtTarget {
    Existing(String),
    New(String),
    Skip,
    Unresolved,
}

#[derive(Debug, Clone)]
struct CreateAccountPlan {
    firm_id: String,
    name: String,
    account_type_id: Option<String>,
    size_cents: i64,
    initial_split_bps: Option<i64>,
    opened_on: Option<String>,
    status: AccountStatus,
}

#[derive(Debug, Clone)]
struct ExtPlan {
    external_id: String,
    existing_account_id: Option<String>,
    existing_account_name: Option<String>,
    currency: String,
    row_count: i64,
    period_start: Option<String>,
    period_end: Option<String>,
    suggested_name: String,
    earliest_date: Option<String>,
    target: ExtTarget,
    create: Option<CreateAccountPlan>,
    target_name: Option<String>,
    resolution_error: Option<String>,
}

impl ExtPlan {
    fn resolved_key(&self) -> Option<String> {
        match &self.target {
            ExtTarget::Existing(id) => Some(id.clone()),
            ExtTarget::New(ext) => Some(format!("new:{ext}")),
            ExtTarget::Skip | ExtTarget::Unresolved => None,
        }
    }
}

#[derive(Debug, Clone)]
struct PlannedCash {
    target_key: String,
    row: CashRawRow,
    kind: CashEventKind,
}

#[derive(Debug, Clone)]
struct PlannedTrade {
    target_key: String,
    row: PerfRow,
    trade_date: String,
    matched_ledger: bool,
}

#[derive(Debug, Clone)]
struct FilePlan {
    file_name: String,
    file_hash: String,
    raw_content: String,
    report_type: Option<ReportType>,
    period_start: Option<String>,
    period_end: Option<String>,
    row_count: i64,
    new_count: i64,
    duplicate_count: i64,
    skipped_count: i64,
    error_count: i64,
    account_external_id: Option<String>,
    resolved_target_key: Option<String>,
    resolved_account_name: Option<String>,
    needs_account: bool,
    already_imported: bool,
    summary: ImportFileSummary,
    warnings: Vec<String>,
    errors: Vec<String>,
    daily_preview: Vec<DailyPreviewItem>,
    new_cash: Vec<PlannedCash>,
    new_trades: Vec<PlannedTrade>,
}

#[derive(Debug, Clone)]
struct ImportPlan {
    files: Vec<FilePlan>,
    external_accounts: Vec<ExtPlan>,
    unknown_types: Vec<ImportUnknownCashType>,
    totals: ImportTotals,
    warnings: Vec<String>,
    errors: Vec<String>,
    can_commit: bool,
    blocking_reasons: Vec<String>,
}

struct ParsedEntry {
    file_name: String,
    content: String,
    #[allow(dead_code)]
    hash: String,
    report: ParsedReport,
}

/* ----------------------------- parsing helpers ----------------------------- */

fn resolve_cash_kind(raw_type: &str, mappings: &HashMap<String, CashEventKind>) -> Option<CashEventKind> {
    match raw_type {
        "Trade Paired" => Some(CashEventKind::TradePnl),
        "Commission" => Some(CashEventKind::Commission),
        "Manual Adjustment" => Some(CashEventKind::Adjustment),
        "Fund Transaction" => Some(CashEventKind::Funding),
        _ => mappings.get(raw_type).copied(),
    }
}

fn push_unique(list: &mut Vec<String>, msg: String) {
    if !list.iter().any(|m| m == &msg) {
        list.push(msg);
    }
}

fn account_maps(
    conn: &Connection,
) -> Result<(HashMap<String, AccountInfo>, HashMap<String, (String, Option<i64>)>, HashMap<String, i64>), String> {
    let mut accounts = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, name, firm_id, account_type_id FROM accounts")
            .map_err(|e| format!("读取账号失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    AccountInfo {
                        name: r.get(1)?,
                        firm_id: r.get(2)?,
                        account_type_id: r.get(3)?,
                    },
                ))
            })
            .map_err(|e| format!("读取账号失败：{e}"))?;
        for row in rows {
            let (id, info) = row.map_err(|e| format!("读取账号失败：{e}"))?;
            accounts.insert(id, info);
        }
    }
    let mut account_types = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, firm_id, split_bps FROM account_types")
            .map_err(|e| format!("读取账号类型失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    (r.get::<_, String>(1)?, r.get::<_, Option<i64>>(2)?),
                ))
            })
            .map_err(|e| format!("读取账号类型失败：{e}"))?;
        for row in rows {
            let (id, info) = row.map_err(|e| format!("读取账号类型失败：{e}"))?;
            account_types.insert(id, info);
        }
    }
    let mut firms = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, default_split_bps FROM firms")
            .map_err(|e| format!("读取机构失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)))
            .map_err(|e| format!("读取机构失败：{e}"))?;
        for row in rows {
            let (id, bps) = row.map_err(|e| format!("读取机构失败：{e}"))?;
            firms.insert(id, bps);
        }
    }
    Ok((accounts, account_types, firms))
}

fn load_aliases(conn: &Connection) -> Result<HashMap<String, String>, String> {
    let mut out = HashMap::new();
    let mut stmt = conn
        .prepare("SELECT external_id, account_id FROM account_aliases WHERE provider = 'tradovate'")
        .map_err(|e| format!("读取账号别名失败：{e}"))?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| format!("读取账号别名失败：{e}"))?;
    for row in rows {
        let (ext, acct) = row.map_err(|e| format!("读取账号别名失败：{e}"))?;
        out.insert(ext, acct);
    }
    Ok(out)
}

/* ----------------------------- plan builder ----------------------------- */

fn build_plan(conn: &Connection, req: &ImportRequest) -> Result<ImportPlan, String> {
    let (accounts, account_types, firms) = account_maps(conn)?;
    let aliases = load_aliases(conn)?;

    let mut committed_hashes: HashSet<String> = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT DISTINCT file_hash FROM import_batches WHERE status = 'committed'")
            .map_err(|e| format!("读取导入记录失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("读取导入记录失败：{e}"))?;
        for row in rows {
            committed_hashes.insert(row.map_err(|e| format!("读取导入记录失败：{e}"))?);
        }
    }

    let mut existing_cash: HashSet<(String, String)> = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT account_id, external_id FROM cash_events")
            .map_err(|e| format!("读取流水失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| format!("读取流水失败：{e}"))?;
        for row in rows {
            existing_cash.insert(row.map_err(|e| format!("读取流水失败：{e}"))?);
        }
    }
    let mut existing_trades: HashSet<(String, String, String)> = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT account_id, buy_fill_id, sell_fill_id FROM trades")
            .map_err(|e| format!("读取交易失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| format!("读取交易失败：{e}"))?;
        for row in rows {
            existing_trades.insert(row.map_err(|e| format!("读取交易失败：{e}"))?);
        }
    }

    // Ledger trade_pnl lookup: (account_key, contract, occurred_at, delta) -> trade_date.
    let mut ledger_lookup: HashMap<(String, String, String, i64), String> = HashMap::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT account_id, contract, occurred_at, trade_date, delta_cents
                 FROM cash_events WHERE kind = 'trade_pnl'",
            )
            .map_err(|e| format!("读取流水失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i64>(4)?,
                ))
            })
            .map_err(|e| format!("读取流水失败：{e}"))?;
        for row in rows {
            let (acct, contract, occurred, trade_date, delta) =
                row.map_err(|e| format!("读取流水失败：{e}"))?;
            ledger_lookup
                .entry((acct, contract, occurred, delta))
                .or_insert(trade_date);
        }
    }

    if req.files.is_empty() {
        return Ok(ImportPlan {
            files: vec![],
            external_accounts: vec![],
            unknown_types: vec![],
            totals: ImportTotals::default(),
            warnings: vec![],
            errors: vec![],
            can_commit: false,
            blocking_reasons: vec!["没有选择要导入的文件".to_string()],
        });
    }

    let parsed_entries: Vec<ParsedEntry> = req
        .files
        .iter()
        .map(|f| {
            let hash = file_hash(&f.content);
            let report = parse_report(&f.content);
            ParsedEntry {
                file_name: f.file_name.clone(),
                content: f.content.clone(),
                hash,
                report,
            }
        })
        .collect();

    // -------- Phase 1: gather external accounts + unknown types --------
    struct ExtAccum {
        row_count: i64,
        period_start: Option<String>,
        period_end: Option<String>,
        currency: String,
    }
    let mut ext_accums: BTreeMap<String, ExtAccum> = BTreeMap::new();
    let mut unknown_map: BTreeMap<String, (i64, i64)> = BTreeMap::new();

    for entry in &parsed_entries {
        if let ParsedReport::CashHistory { rows, .. } = &entry.report {
            for row in rows.iter().flatten() {
                let acc = ext_accums.entry(row.account_external.clone()).or_insert(ExtAccum {
                    row_count: 0,
                    period_start: None,
                    period_end: None,
                    currency: row.currency.clone(),
                });
                acc.row_count += 1;
                acc.currency = row.currency.clone();
                acc.period_start = Some(match &acc.period_start {
                    Some(s) if s <= &row.trade_date => s.clone(),
                    _ => row.trade_date.clone(),
                });
                acc.period_end = Some(match &acc.period_end {
                    Some(s) if s >= &row.trade_date => s.clone(),
                    _ => row.trade_date.clone(),
                });
                if resolve_cash_kind(&row.raw_type, &req.type_mappings).is_none() {
                    let e = unknown_map.entry(row.raw_type.clone()).or_insert((0, 0));
                    e.0 += 1;
                    e.1 += row.delta_cents;
                }
            }
        }
    }

    let mut extra_errors: Vec<String> = Vec::new();
    let mut ext_plans_ordered: Vec<ExtPlan> = Vec::new();
    let mut ext_plan_index: HashMap<String, usize> = HashMap::new();
    for (ext_id, accum) in ext_accums {
        let alias_account = aliases.get(&ext_id).and_then(|id| {
            accounts
                .get(id)
                .map(|a| (id.clone(), a.name.clone()))
        });
        let existing_account_id = aliases.get(&ext_id).cloned();
        let existing_account_name = existing_account_id
            .as_ref()
            .and_then(|id| accounts.get(id).map(|a| a.name.clone()));

        let mut target = ExtTarget::Unresolved;
        let mut create_plan: Option<CreateAccountPlan> = None;
        let mut target_name: Option<String> = None;
        let mut resolution_error: Option<String> = None;

        match req.resolutions.get(&ext_id) {
            Some(ExternalAccountResolution::Skip) => {
                target = ExtTarget::Skip;
            }
            Some(ExternalAccountResolution::Existing { account_id }) => {
                if let Some(info) = accounts.get(account_id) {
                    target = ExtTarget::Existing(account_id.clone());
                    target_name = Some(info.name.clone());
                } else {
                    let msg = format!("外部账号 {ext_id} 指定的归属账号不存在：{account_id}");
                    resolution_error = Some(msg.clone());
                    extra_errors.push(msg);
                }
            }
            Some(ExternalAccountResolution::Create {
                firm_id,
                name,
                account_type_id,
                size_cents,
                initial_split_bps,
                opened_on,
                status,
            }) => {
                let mut err: Option<String> = None;
                let trimmed_name = name.trim().to_string();
                if trimmed_name.is_empty() {
                    err = Some(format!("外部账号 {ext_id} 的新账号名称不能为空"));
                } else if !firms.contains_key(firm_id) {
                    err = Some(format!("外部账号 {ext_id} 指定的机构不存在：{firm_id}"));
                } else if *size_cents <= 0 {
                    err = Some(format!("外部账号 {ext_id} 的新账号规模必须大于 0"));
                } else if let Some(tid) = account_type_id {
                    match account_types.get(tid) {
                        Some((tfirm, _)) if tfirm == firm_id => {}
                        Some(_) => {
                            err = Some(format!("外部账号 {ext_id} 的账号类型不属于所选机构"));
                        }
                        None => {
                            err = Some(format!("外部账号 {ext_id} 的账号类型不存在：{tid}"));
                        }
                    }
                }
                if err.is_none() {
                    if let Some(bps) = initial_split_bps {
                        if let Err(e) = validate_bps(*bps) {
                            err = Some(format!("外部账号 {ext_id}：{e}"));
                        }
                    }
                }
                let mut opened_clean: Option<String> = None;
                if err.is_none() {
                    match normalize_optional_date(opened_on.clone(), "生效日期") {
                        Ok(v) => opened_clean = v,
                        Err(e) => err = Some(format!("外部账号 {ext_id}：{e}")),
                    }
                }
                if let Some(e) = err {
                    resolution_error = Some(e.clone());
                    extra_errors.push(e);
                } else {
                    let cp = CreateAccountPlan {
                        firm_id: firm_id.clone(),
                        name: trimmed_name.clone(),
                        account_type_id: account_type_id.clone(),
                        size_cents: *size_cents,
                        initial_split_bps: *initial_split_bps,
                        opened_on: opened_clean,
                        status: status.unwrap_or(AccountStatus::Funded),
                    };
                    target = ExtTarget::New(ext_id.clone());
                    target_name = Some(cp.name.clone());
                    create_plan = Some(cp);
                }
            }
            None => {
                if let Some((acct_id, acct_name)) = alias_account {
                    target = ExtTarget::Existing(acct_id.clone());
                    target_name = Some(acct_name);
                } else {
                    target = ExtTarget::Unresolved;
                }
            }
        }

        let suggested_name = create_plan
            .as_ref()
            .map(|c| c.name.clone())
            .unwrap_or_else(|| ext_id.clone());
        let earliest_date = accum.period_start.clone();
        let plan = ExtPlan {
            external_id: ext_id.clone(),
            existing_account_id,
            existing_account_name,
            currency: accum.currency,
            row_count: accum.row_count,
            period_start: accum.period_start,
            period_end: accum.period_end,
            suggested_name,
            earliest_date,
            target,
            create: create_plan,
            target_name,
            resolution_error,
        };
        ext_plan_index.insert(ext_id, ext_plans_ordered.len());
        ext_plans_ordered.push(plan);
    }

    // Current-request trade_pnl events are visible to Performance matching.
    for entry in &parsed_entries {
        if let ParsedReport::CashHistory { rows, .. } = &entry.report {
            for row in rows.iter().flatten() {
                if let Some(kind) = resolve_cash_kind(&row.raw_type, &req.type_mappings) {
                    if kind == CashEventKind::TradePnl {
                        if let Some(idx) = ext_plan_index.get(&row.account_external) {
                            let ext = &ext_plans_ordered[*idx];
                            if let Some(key) = ext.resolved_key() {
                                ledger_lookup
                                    .entry((
                                        key,
                                        row.contract.clone(),
                                        row.occurred_at.clone(),
                                        row.delta_cents,
                                    ))
                                    .or_insert_with(|| row.trade_date.clone());
                            }
                        }
                    }
                }
            }
        }
    }

    // -------- Phase 2: Performance binding targets --------
    struct PerfBinding {
        target_key: Option<String>,
        needs_account: bool,
        error: Option<String>,
    }
    // Auto target: all resolved non-skipped Cash History rows point at one account.
    let mut auto_keys: HashSet<String> = HashSet::new();
    let mut cash_unresolved = false;
    let mut saw_cash = false;
    for entry in &parsed_entries {
        if let ParsedReport::CashHistory { rows, .. } = &entry.report {
            for row in rows.iter().flatten() {
                saw_cash = true;
                if let Some(idx) = ext_plan_index.get(&row.account_external) {
                    match &ext_plans_ordered[*idx].target {
                        ExtTarget::Existing(id) => {
                            auto_keys.insert(id.clone());
                        }
                        ExtTarget::New(ext) => {
                            auto_keys.insert(format!("new:{ext}"));
                        }
                        ExtTarget::Skip => {}
                        ExtTarget::Unresolved => cash_unresolved = true,
                    }
                } else {
                    cash_unresolved = true;
                }
            }
        }
    }
    let auto_target = if saw_cash && !cash_unresolved && auto_keys.len() == 1 {
        auto_keys.into_iter().next()
    } else {
        None
    };

    let mut perf_bindings: HashMap<usize, PerfBinding> = HashMap::new();
    for (idx, entry) in parsed_entries.iter().enumerate() {
        if !matches!(entry.report, ParsedReport::Performance { .. }) {
            continue;
        }
        let mut target_key: Option<String> = None;
        let mut needs_account = false;
        let mut error: Option<String> = None;
        if let Some(assign) = req.performance_assignments.get(&entry.file_name) {
            let value = assign.trim();
            if let Some(ext_id) = value.strip_prefix("new:") {
                let ok = ext_plan_index
                    .get(ext_id)
                    .map(|i| matches!(ext_plans_ordered[*i].target, ExtTarget::New(_)))
                    .unwrap_or(false);
                if ok {
                    target_key = Some(format!("new:{ext_id}"));
                } else {
                    needs_account = true;
                    error = Some(format!(
                        "Performance 文件 {} 绑定的新账号不存在：{value}",
                        entry.file_name
                    ));
                }
            } else if accounts.contains_key(value) {
                target_key = Some(value.to_string());
            } else {
                needs_account = true;
                error = Some(format!(
                    "Performance 文件 {} 绑定的账号不存在：{value}",
                    entry.file_name
                ));
            }
        } else if let Some(auto) = &auto_target {
            target_key = Some(auto.clone());
        } else {
            needs_account = true;
            error = Some(format!(
                "Performance 文件 {} 无法确定归属账号，请选择绑定账号",
                entry.file_name
            ));
        }
        perf_bindings.insert(
            idx,
            PerfBinding {
                target_key,
                needs_account,
                error,
            },
        );
    }

    // -------- Phase 3: plan rows --------
    let mut seen_cash: HashSet<(String, String)> = HashSet::new();
    let mut seen_trades: HashSet<(String, String, String)> = HashSet::new();
    let mut cash_covered_accounts: HashSet<String> = HashSet::new();
    let mut files: Vec<FilePlan> = Vec::new();
    let mut global_errors: Vec<String> = Vec::new();
    let mut global_warnings: Vec<String> = Vec::new();
    let mut blocking_reasons: Vec<String> = Vec::new();

    for e in &extra_errors {
        push_unique(&mut global_errors, e.clone());
    }

    for (idx, entry) in parsed_entries.into_iter().enumerate() {
        match entry.report {
            ParsedReport::Unrecognized {
                file_hash: hash,
                errors,
            } => {
                let fp = FilePlan {
                    file_name: entry.file_name.clone(),
                    file_hash: hash,
                    raw_content: entry.content,
                    report_type: None,
                    period_start: None,
                    period_end: None,
                    row_count: 0,
                    new_count: 0,
                    duplicate_count: 0,
                    skipped_count: 0,
                    error_count: errors.len() as i64,
                    account_external_id: None,
                    resolved_target_key: None,
                    resolved_account_name: None,
                    needs_account: false,
                    already_imported: false,
                    summary: ImportFileSummary::default(),
                    warnings: vec![],
                    errors: errors.clone(),
                    daily_preview: vec![],
                    new_cash: vec![],
                    new_trades: vec![],
                };
                for err in &errors {
                    push_unique(
                        &mut global_errors,
                        format!("{}：{}", entry.file_name, err),
                    );
                }
                push_unique(
                    &mut blocking_reasons,
                    format!("文件 {} 无法识别或格式错误", entry.file_name),
                );
                files.push(fp);
            }
            ParsedReport::Performance {
                file_hash: hash,
                rows,
                row_count,
            } => {
                let binding = perf_bindings.remove(&idx).unwrap_or(PerfBinding {
                    target_key: None,
                    needs_account: true,
                    error: Some(format!(
                        "Performance 文件 {} 无法确定归属账号",
                        entry.file_name
                    )),
                });
                let mut errors: Vec<String> = Vec::new();
                let mut valid_rows: Vec<PerfRow> = Vec::new();
                let mut row_errors = 0i64;
                for row in rows {
                    match row {
                        Ok(r) => valid_rows.push(r),
                        Err(e) => {
                            row_errors += 1;
                            errors.push(e);
                        }
                    }
                }
                if let Some(e) = &binding.error {
                    errors.push(e.clone());
                }
                if binding.needs_account {
                    push_unique(
                        &mut blocking_reasons,
                        format!("Performance 文件 {} 需要绑定账号", entry.file_name),
                    );
                }
                let already_imported = committed_hashes.contains(&hash);
                let target_key = binding.target_key.clone();
                let mut summary = ImportFileSummary::default();
                let mut daily_map: BTreeMap<String, i64> = BTreeMap::new();
                let mut new_trades: Vec<PlannedTrade> = Vec::new();
                let mut new_count = 0i64;
                let mut duplicate_count = 0i64;
                let mut period_start: Option<String> = None;
                let mut period_end: Option<String> = None;
                let mut warnings: Vec<String> = Vec::new();
                if already_imported {
                    warnings.push("该文件与已提交的导入记录完全相同，不会重复导入".to_string());
                }

                for row in &valid_rows {
                    let matched_date = target_key.as_ref().and_then(|key| {
                        ledger_lookup
                            .get(&(
                                key.clone(),
                                row.symbol.clone(),
                                row.exit_at.clone(),
                                row.pnl_cents,
                            ))
                            .cloned()
                    });
                    let matched_ledger = matched_date.is_some();
                    let trade_date = matched_date
                        .unwrap_or_else(|| row.exit_at.chars().take(10).collect());
                    period_start = Some(match &period_start {
                        Some(s) if s <= &trade_date => s.clone(),
                        _ => trade_date.clone(),
                    });
                    period_end = Some(match &period_end {
                        Some(s) if s >= &trade_date => s.clone(),
                        _ => trade_date.clone(),
                    });

                    let Some(key) = target_key.as_ref() else {
                        continue;
                    };
                    if already_imported {
                        duplicate_count += 1;
                        continue;
                    }
                    let dedupe_key = (
                        key.clone(),
                        row.buy_fill_id.clone(),
                        row.sell_fill_id.clone(),
                    );
                    if existing_trades.contains(&dedupe_key) || seen_trades.contains(&dedupe_key) {
                        duplicate_count += 1;
                        continue;
                    }
                    seen_trades.insert(dedupe_key);
                    new_count += 1;
                    summary.gross_trade_pnl_cents += row.pnl_cents;
                    summary.net_pnl_cents += row.pnl_cents;
                    summary.trade_count += 1;
                    if row.pnl_cents > 0 {
                        summary.win_trade_count += 1;
                    }
                    if row.pnl_cents == 0 {
                        summary.zero_pnl_trades += 1;
                    }
                    if matched_ledger {
                        summary.matched_trades += 1;
                    } else {
                        summary.unmatched_trades += 1;
                    }
                    *daily_map.entry(trade_date.clone()).or_insert(0) += row.pnl_cents;
                    new_trades.push(PlannedTrade {
                        target_key: key.clone(),
                        row: row.clone(),
                        trade_date,
                        matched_ledger,
                    });
                }

                let resolved_account_name = target_key.as_ref().and_then(|key| {
                    if let Some(ext) = key.strip_prefix("new:") {
                        ext_plan_index
                            .get(ext)
                            .map(|i| ext_plans_ordered[*i].target_name.clone())
                            .unwrap_or(None)
                    } else {
                        accounts.get(key).map(|a| a.name.clone())
                    }
                });
                let daily_preview = daily_map
                    .into_iter()
                    .map(|(date, amount_cents)| DailyPreviewItem {
                        date,
                        label: "毛盈亏".to_string(),
                        amount_cents,
                    })
                    .collect();
                let fp = FilePlan {
                    file_name: entry.file_name.clone(),
                    file_hash: hash,
                    raw_content: entry.content,
                    report_type: Some(ReportType::Performance),
                    period_start,
                    period_end,
                    row_count,
                    new_count,
                    duplicate_count,
                    skipped_count: 0,
                    error_count: row_errors,
                    account_external_id: None,
                    resolved_target_key: target_key,
                    resolved_account_name,
                    needs_account: binding.needs_account,
                    already_imported,
                    summary,
                    warnings,
                    errors,
                    daily_preview,
                    new_cash: vec![],
                    new_trades,
                };
                for e in &fp.errors {
                    push_unique(&mut global_errors, format!("{}：{}", fp.file_name, e));
                }
                for w in &fp.warnings {
                    push_unique(&mut global_warnings, format!("{}：{}", fp.file_name, w));
                }
                if row_errors > 0 {
                    push_unique(
                        &mut blocking_reasons,
                        format!("文件 {} 有 {} 行解析失败", fp.file_name, row_errors),
                    );
                }
                files.push(fp);
            }
            ParsedReport::CashHistory {
                file_hash: hash,
                rows,
                row_count,
            } => {
                let mut errors: Vec<String> = Vec::new();
                let mut row_errors = 0i64;
                let mut valid_rows: Vec<CashRawRow> = Vec::new();
                for row in rows {
                    match row {
                        Ok(r) => valid_rows.push(r),
                        Err(e) => {
                            row_errors += 1;
                            errors.push(e);
                        }
                    }
                }
                let already_imported = committed_hashes.contains(&hash);
                let mut warnings: Vec<String> = Vec::new();
                if already_imported {
                    warnings.push("该文件与已提交的导入记录完全相同，不会重复导入".to_string());
                }

                // Balance chain + starting/ending per external account.
                struct ChainState {
                    first_amount: i64,
                    first_delta: i64,
                    last_amount: i64,
                    prev_amount: Option<i64>,
                    prev_delta: Option<i64>,
                    ok: bool,
                    reported_break: bool,
                }
                let mut chains: BTreeMap<String, ChainState> = BTreeMap::new();
                let mut ext_ids_seen: HashSet<String> = HashSet::new();
                let mut period_start: Option<String> = None;
                let mut period_end: Option<String> = None;
                for row in &valid_rows {
                    ext_ids_seen.insert(row.account_external.clone());
                    period_start = Some(match &period_start {
                        Some(s) if s <= &row.trade_date => s.clone(),
                        _ => row.trade_date.clone(),
                    });
                    period_end = Some(match &period_end {
                        Some(s) if s >= &row.trade_date => s.clone(),
                        _ => row.trade_date.clone(),
                    });
                    let st = chains.entry(row.account_external.clone()).or_insert_with(|| ChainState {
                        first_amount: row.amount_cents,
                        first_delta: row.delta_cents,
                        last_amount: row.amount_cents,
                        prev_amount: None,
                        prev_delta: None,
                        ok: true,
                        reported_break: false,
                    });
                    if let (Some(pa), Some(_pd)) = (st.prev_amount, st.prev_delta) {
                        if pa + row.delta_cents != row.amount_cents && !st.reported_break {
                            st.ok = false;
                            st.reported_break = true;
                            warnings.push(format!(
                                "账户 {} 的余额链不连续（上一余额 + 当前 Delta 不等于当前余额），请确认导出区间",
                                row.account_external
                            ));
                        }
                    }
                    if !st.ok {
                        // stay false
                    }
                    st.prev_amount = Some(row.amount_cents);
                    st.prev_delta = Some(row.delta_cents);
                    st.last_amount = row.amount_cents;
                }
                let mut starting_sum = 0i64;
                let mut ending_sum = 0i64;
                let mut chain_ok = true;
                if !chains.is_empty() {
                    for st in chains.values() {
                        starting_sum += st.first_amount - st.first_delta;
                        ending_sum += st.last_amount;
                        if !st.ok {
                            chain_ok = false;
                        }
                    }
                }

                let mut summary = ImportFileSummary::default();
                summary.starting_balance_cents = if chains.is_empty() { None } else { Some(starting_sum) };
                summary.ending_balance_cents = if chains.is_empty() { None } else { Some(ending_sum) };
                summary.balance_chain_ok = if chains.is_empty() { None } else { Some(chain_ok) };

                let mut new_cash: Vec<PlannedCash> = Vec::new();
                let mut new_count = 0i64;
                let mut duplicate_count = 0i64;
                let mut skipped_count = 0i64;
                let mut daily_map: BTreeMap<String, i64> = BTreeMap::new();
                let mut resolved_keys_for_file: HashSet<String> = HashSet::new();

                for row in &valid_rows {
                    let ext = ext_plan_index.get(&row.account_external).map(|i| &ext_plans_ordered[*i]);
                    if let Some(ext) = ext {
                        match &ext.target {
                            ExtTarget::Existing(id) => {
                                resolved_keys_for_file.insert(id.clone());
                            }
                            ExtTarget::New(e) => {
                                resolved_keys_for_file.insert(format!("new:{e}"));
                            }
                            _ => {}
                        }
                        if let Some(err) = &ext.resolution_error {
                            if !errors.iter().any(|m| m == err) {
                                errors.push(err.clone());
                            }
                        }
                    }
                    let mapping = resolve_cash_kind(&row.raw_type, &req.type_mappings);
                    let Some(kind) = mapping else {
                        // Unmapped unknown type: excluded from importable rows.
                        continue;
                    };
                    if kind == CashEventKind::Ignore {
                        skipped_count += 1;
                        continue;
                    }
                    let target = ext.map(|e| e.target.clone()).unwrap_or(ExtTarget::Unresolved);
                    let target_key = match target {
                        ExtTarget::Existing(id) => Some(id),
                        ExtTarget::New(e) => Some(format!("new:{e}")),
                        ExtTarget::Skip => {
                            skipped_count += 1;
                            continue;
                        }
                        ExtTarget::Unresolved => continue,
                    };
                    let Some(key) = target_key else { continue };
                    if already_imported {
                        duplicate_count += 1;
                        continue;
                    }
                    let dedupe_key = (key.clone(), row.external_id.clone());
                    if existing_cash.contains(&dedupe_key) || seen_cash.contains(&dedupe_key) {
                        duplicate_count += 1;
                        continue;
                    }
                    seen_cash.insert(dedupe_key);
                    new_count += 1;
                    match kind {
                        CashEventKind::TradePnl => {
                            summary.gross_trade_pnl_cents += row.delta_cents;
                            summary.trade_count += 1;
                            if row.delta_cents > 0 {
                                summary.win_trade_count += 1;
                            }
                        }
                        CashEventKind::Commission => {
                            summary.commission_cents += row.delta_cents;
                        }
                        CashEventKind::Adjustment => {
                            summary.adjustment_cents += row.delta_cents;
                        }
                        CashEventKind::OtherFee | CashEventKind::OtherIncome => {
                            summary.other_cents += row.delta_cents;
                        }
                        CashEventKind::Funding => {
                            summary.funding_cents += row.delta_cents;
                        }
                        CashEventKind::Transfer | CashEventKind::Ignore => {}
                    }
                    if kind.contributes_pnl() {
                        *daily_map.entry(row.trade_date.clone()).or_insert(0) += row.delta_cents;
                    }
                    new_cash.push(PlannedCash {
                        target_key: key,
                        row: row.clone(),
                        kind,
                    });
                }
                summary.net_pnl_cents = summary.gross_trade_pnl_cents
                    + summary.commission_cents
                    + summary.adjustment_cents
                    + summary.other_cents;
                cash_covered_accounts.extend(resolved_keys_for_file.iter().cloned());

                let account_external_id = if ext_ids_seen.len() == 1 {
                    ext_ids_seen.iter().next().cloned()
                } else {
                    None
                };
                let resolved_target_key = if resolved_keys_for_file.len() == 1 {
                    resolved_keys_for_file.iter().next().cloned()
                } else {
                    None
                };
                let resolved_account_name = resolved_target_key.as_ref().and_then(|key| {
                    if let Some(ext) = key.strip_prefix("new:") {
                        ext_plan_index
                            .get(ext)
                            .map(|i| ext_plans_ordered[*i].target_name.clone())
                            .unwrap_or(None)
                    } else {
                        accounts.get(key).map(|a| a.name.clone())
                    }
                });
                let daily_preview = daily_map
                    .into_iter()
                    .map(|(date, amount_cents)| DailyPreviewItem {
                        date,
                        label: "净盈亏".to_string(),
                        amount_cents,
                    })
                    .collect();
                let fp = FilePlan {
                    file_name: entry.file_name.clone(),
                    file_hash: hash,
                    raw_content: entry.content,
                    report_type: Some(ReportType::CashHistory),
                    period_start,
                    period_end,
                    row_count,
                    new_count,
                    duplicate_count,
                    skipped_count,
                    error_count: row_errors,
                    account_external_id,
                    resolved_target_key,
                    resolved_account_name,
                    needs_account: false,
                    already_imported,
                    summary,
                    warnings,
                    errors,
                    daily_preview,
                    new_cash,
                    new_trades: vec![],
                };
                for e in &fp.errors {
                    push_unique(&mut global_errors, format!("{}：{}", fp.file_name, e));
                }
                for w in &fp.warnings {
                    push_unique(&mut global_warnings, format!("{}：{}", fp.file_name, w));
                }
                if row_errors > 0 {
                    push_unique(
                        &mut blocking_reasons,
                        format!("文件 {} 有 {} 行解析失败", fp.file_name, row_errors),
                    );
                }
                files.push(fp);
            }
        }
    }

    // -------- Phase 4: blocking reasons / totals --------
    let external_accounts: Vec<ExtPlan> = ext_plans_ordered;
    for ext in &external_accounts {
        match &ext.target {
            ExtTarget::Unresolved => {
                if ext.resolution_error.is_none() {
                    push_unique(
                        &mut blocking_reasons,
                        format!("外部账号 {} 尚未指定归属账号", ext.external_id),
                    );
                } else {
                    push_unique(
                        &mut blocking_reasons,
                        format!("外部账号 {} 的归属设置无效", ext.external_id),
                    );
                }
            }
            _ => {}
        }
    }
    let unknown_types: Vec<ImportUnknownCashType> = unknown_map
        .into_iter()
        .map(|(raw_type, (count, total_cents))| ImportUnknownCashType {
            raw_type,
            count,
            total_cents,
        })
        .collect();
    if !unknown_types.is_empty() {
        let names: Vec<String> = unknown_types.iter().map(|u| u.raw_type.clone()).collect();
        let msg = format!(
            "存在未映射的 Cash Change Type：{}，请先设置类型映射",
            names.join("、")
        );
        push_unique(&mut blocking_reasons, msg.clone());
        push_unique(&mut global_errors, msg);
    }

    let mut totals = ImportTotals::default();
    for f in &files {
        totals.row_count += f.row_count;
        totals.new_rows += f.new_count;
        totals.duplicate_rows += f.duplicate_count;
        totals.skipped_rows += f.skipped_count;
        totals.error_rows += f.error_count;
        totals.new_cash_events += f.new_cash.len() as i64;
        totals.new_trades += f.new_trades.len() as i64;
        // Cash History is authoritative for any account covered by a
        // cash_history file in this request; Performance P&L is only added
        // to the combined totals when its target account is not covered.
        let include_pnl_in_totals = match f.report_type {
            Some(ReportType::CashHistory) => true,
            Some(ReportType::Performance) => match &f.resolved_target_key {
                Some(key) => !cash_covered_accounts.contains(key),
                None => true,
            },
            None => false,
        };
        if include_pnl_in_totals {
            totals.gross_trade_pnl_cents += f.summary.gross_trade_pnl_cents;
            totals.commission_cents += f.summary.commission_cents;
            totals.adjustment_cents += f.summary.adjustment_cents;
            totals.other_cents += f.summary.other_cents;
            totals.net_pnl_cents += f.summary.net_pnl_cents;
        }
    }
    if totals.new_rows == 0 {
        push_unique(
            &mut blocking_reasons,
            "没有可导入的新记录（可能全部为重复、已跳过或未解析）".to_string(),
        );
    }
    if !extra_errors.is_empty() {
        // already represented in blocking reasons per external account
    }

    let can_commit = blocking_reasons.is_empty();

    Ok(ImportPlan {
        files,
        external_accounts,
        unknown_types,
        totals,
        warnings: global_warnings,
        errors: global_errors,
        can_commit,
        blocking_reasons,
    })
}

/* ----------------------------- public preview / commit ----------------------------- */

pub fn preview_import(conn: &Connection, req: &ImportRequest) -> Result<ImportPreviewResponse, String> {
    let plan = build_plan(conn, req)?;
    Ok(plan_to_preview_response(&plan))
}

fn plan_to_preview_response(plan: &ImportPlan) -> ImportPreviewResponse {
    let files: Vec<ImportPreviewFile> = plan
        .files
        .iter()
        .map(|f| ImportPreviewFile {
            file_name: f.file_name.clone(),
            file_hash: f.file_hash.clone(),
            report_type: f.report_type,
            period_start: f.period_start.clone(),
            period_end: f.period_end.clone(),
            row_count: f.row_count,
            new_count: f.new_count,
            duplicate_count: f.duplicate_count,
            skipped_count: f.skipped_count,
            error_count: f.error_count,
            account_external_id: f.account_external_id.clone(),
            resolved_account_id: f.resolved_target_key.clone(),
            resolved_account_name: f.resolved_account_name.clone(),
            needs_account: f.needs_account,
            already_imported: f.already_imported,
            summary: f.summary.clone(),
            warnings: f.warnings.clone(),
            errors: f.errors.clone(),
            daily_preview: f.daily_preview.clone(),
        })
        .collect();
    let external_accounts: Vec<ImportExternalAccount> = plan
        .external_accounts
        .iter()
        .map(|e| ImportExternalAccount {
            external_id: e.external_id.clone(),
            existing_account_id: e.existing_account_id.clone(),
            existing_account_name: e.existing_account_name.clone(),
            currency: e.currency.clone(),
            row_count: e.row_count,
            period_start: e.period_start.clone(),
            period_end: e.period_end.clone(),
            suggested_name: e.suggested_name.clone(),
        })
        .collect();
    ImportPreviewResponse {
        files,
        external_accounts,
        unknown_cash_types: plan.unknown_types.clone(),
        totals: plan.totals.clone(),
        warnings: plan.warnings.clone(),
        errors: plan.errors.clone(),
        can_commit: plan.can_commit,
        blocking_reasons: plan.blocking_reasons.clone(),
    }
}

fn map_target_key(
    key: &str,
    created_map: &HashMap<String, String>,
) -> Result<String, String> {
    if key.starts_with("new:") {
        created_map
            .get(key)
            .cloned()
            .ok_or_else(|| format!("导入计划中的新账号尚未创建：{key}"))
    } else {
        Ok(key.to_string())
    }
}

pub fn commit_import(conn: &mut Connection, req: &ImportRequest) -> Result<ImportCommitResponse, String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启导入事务失败：{e}"))?;
    let plan = build_plan(&tx, req)?;
    if !plan.can_commit {
        let reason = if plan.blocking_reasons.is_empty() {
            "导入校验未通过".to_string()
        } else {
            plan.blocking_reasons.join("；")
        };
        return Err(format!("无法导入：{reason}"));
    }
    let now = crate::util::now_iso();
    let group_id = new_id("grp");
    tx.execute(
        "INSERT INTO import_groups (id, imported_at, status, rolled_back_at) VALUES (?, ?, 'committed', NULL)",
        params![group_id, now],
    )
    .map_err(|e| format!("创建导入批次失败：{e}"))?;

    // Create accounts for `create` resolutions + bind aliases.
    let mut created_map: HashMap<String, String> = HashMap::new();
    let mut created_ids: Vec<String> = Vec::new();
    let mut account_names: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = tx
            .prepare("SELECT id, name FROM accounts")
            .map_err(|e| format!("读取账号失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| format!("读取账号失败：{e}"))?;
        for row in rows {
            let (id, name) = row.map_err(|e| format!("读取账号失败：{e}"))?;
            account_names.insert(id, name);
        }
    }

    for ext in &plan.external_accounts {
        if let (ExtTarget::New(ext_id), Some(cp)) = (&ext.target, &ext.create) {
            let actual_id = new_id("acct");
            let opened_on = cp
                .opened_on
                .clone()
                .or_else(|| ext.earliest_date.clone())
                .unwrap_or_else(today_iso);
            // Resolve creation split.
            let (split_bps, split_source): (i64, SplitSource) = if let Some(bps) = cp.initial_split_bps {
                (bps, SplitSource::AccountOverride)
            } else if let Some(tid) = &cp.account_type_id {
                let type_split: Option<i64> = tx
                    .query_row(
                        "SELECT split_bps FROM account_types WHERE id = ?1",
                        params![tid],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|e| format!("读取账号类型失败：{e}"))?
                    .flatten();
                if let Some(bps) = type_split {
                    (bps, SplitSource::AccountType)
                } else {
                    let firm_split: i64 = tx
                        .query_row(
                            "SELECT default_split_bps FROM firms WHERE id = ?1",
                            params![cp.firm_id],
                            |r| r.get(0),
                        )
                        .map_err(|e| format!("读取机构分成比例失败：{e}"))?;
                    (firm_split, SplitSource::FirmDefault)
                }
            } else {
                let firm_split: i64 = tx
                    .query_row(
                        "SELECT default_split_bps FROM firms WHERE id = ?1",
                        params![cp.firm_id],
                        |r| r.get(0),
                    )
                    .map_err(|e| format!("读取机构分成比例失败：{e}"))?;
                (firm_split, SplitSource::FirmDefault)
            };
            tx.execute(
                "INSERT INTO accounts (id, firm_id, account_type_id, name, size_cents, status, opened_on, closed_on, notes, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, '', ?8)",
                params![
                    actual_id,
                    cp.firm_id,
                    cp.account_type_id,
                    cp.name,
                    cp.size_cents,
                    cp.status.as_str(),
                    opened_on,
                    now
                ],
            )
            .map_err(|e| format!("创建账号失败：{e}"))?;
            tx.execute(
                "INSERT INTO account_split_rates (id, account_id, effective_from, split_bps, source, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![
                    new_id("split"),
                    actual_id,
                    opened_on,
                    split_bps,
                    split_source.as_str(),
                    now
                ],
            )
            .map_err(|e| format!("创建账号分成记录失败：{e}"))?;
            tx.execute(
                "INSERT INTO account_status_history (id, account_id, status, changed_at) VALUES (?1, ?2, ?3, ?4)",
                params![new_id("shist"), actual_id, cp.status.as_str(), now],
            )
            .map_err(|e| format!("记录账号状态失败：{e}"))?;
            let key = format!("new:{ext_id}");
            created_map.insert(key, actual_id.clone());
            created_ids.push(actual_id.clone());
            account_names.insert(actual_id, cp.name.clone());
        }
    }

    // Bind aliases for every resolved external account (auto-existing no-op update).
    for ext in &plan.external_accounts {
        let actual = match &ext.target {
            ExtTarget::Existing(id) => Some(id.clone()),
            ExtTarget::New(ext_id) => created_map.get(&format!("new:{ext_id}")).cloned(),
            ExtTarget::Skip | ExtTarget::Unresolved => None,
        };
        if let Some(account_id) = actual {
            tx.execute(
                "INSERT INTO account_aliases (id, account_id, provider, external_id, label, created_at)
                 VALUES (?1, ?2, 'tradovate', ?3, ?4, ?5)
                 ON CONFLICT(provider, external_id) DO UPDATE SET account_id = excluded.account_id",
                params![
                    new_id("alias"),
                    account_id,
                    ext.external_id,
                    ext.external_id,
                    now
                ],
            )
            .map_err(|e| format!("保存账号别名失败：{e}"))?;
        }
    }

    let mut batches_for_response: Vec<ImportBatch> = Vec::new();
    for f in &plan.files {
        let report_type = match f.report_type {
            Some(rt) => rt,
            None => continue,
        };
        let batch_account_id = match &f.resolved_target_key {
            Some(key) => Some(map_target_key(key, &created_map)?),
            None => None,
        };
        let batch_account_name = batch_account_id
            .as_ref()
            .and_then(|id| account_names.get(id).cloned());
        let batch_id = new_id("bat");
        let summary_json = serde_json::to_string(&f.summary)
            .map_err(|e| format!("序列化导入摘要失败：{e}"))?;
        tx.execute(
            "INSERT INTO import_batches
             (id, group_id, file_name, file_hash, report_type, account_id, imported_at,
              period_start, period_end, row_count, new_count, duplicate_count, error_count,
              status, rolled_back_at, summary_json, raw_content)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 'committed', NULL, ?14, ?15)",
            params![
                batch_id,
                group_id,
                f.file_name,
                f.file_hash,
                report_type.as_str(),
                batch_account_id,
                now,
                f.period_start,
                f.period_end,
                f.row_count,
                f.new_count,
                f.duplicate_count,
                f.error_count,
                summary_json,
                f.raw_content
            ],
        )
        .map_err(|e| format!("保存导入批次失败：{e}"))?;

        for c in &f.new_cash {
            let actual_account = map_target_key(&c.target_key, &created_map)?;
            tx.execute(
                "INSERT INTO cash_events
                 (id, account_id, batch_id, external_id, occurred_at, trade_date, delta_cents,
                  amount_cents, kind, raw_type, currency, contract, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    new_id("ev"),
                    actual_account,
                    batch_id,
                    c.row.external_id,
                    c.row.occurred_at,
                    c.row.trade_date,
                    c.row.delta_cents,
                    c.row.amount_cents,
                    c.kind.as_str(),
                    c.row.raw_type,
                    c.row.currency,
                    c.row.contract,
                    now
                ],
            )
            .map_err(|e| format!("保存资金流水失败：{e}"))?;
        }
        for t in &f.new_trades {
            let actual_account = map_target_key(&t.target_key, &created_map)?;
            tx.execute(
                "INSERT INTO trades
                 (id, account_id, batch_id, symbol, qty, buy_fill_id, sell_fill_id, buy_price,
                  sell_price, pnl_cents, bought_at, sold_at, exit_at, duration_sec, trade_date,
                  matched_ledger, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)",
                params![
                    new_id("tr"),
                    actual_account,
                    batch_id,
                    t.row.symbol,
                    t.row.qty,
                    t.row.buy_fill_id,
                    t.row.sell_fill_id,
                    t.row.buy_price,
                    t.row.sell_price,
                    t.row.pnl_cents,
                    t.row.bought_at,
                    t.row.sold_at,
                    t.row.exit_at,
                    t.row.duration_sec,
                    t.trade_date,
                    if t.matched_ledger { 1i64 } else { 0i64 },
                    now
                ],
            )
            .map_err(|e| format!("保存交易明细失败：{e}"))?;
        }

        batches_for_response.push(ImportBatch {
            id: batch_id,
            group_id: group_id.clone(),
            file_name: f.file_name.clone(),
            file_hash: f.file_hash.clone(),
            report_type,
            account_id: batch_account_id,
            account_name: batch_account_name,
            imported_at: now.clone(),
            period_start: f.period_start.clone(),
            period_end: f.period_end.clone(),
            row_count: f.row_count,
            new_count: f.new_count,
            duplicate_count: f.duplicate_count,
            error_count: f.error_count,
            status: "committed".to_string(),
            rolled_back_at: None,
            summary: f.summary.clone(),
        });
    }

    let mut accounts_created: Vec<AccountSummary> = Vec::new();
    for id in &created_ids {
        let summary = crate::metrics::account_summary(&tx, id)?;
        accounts_created.push(summary);
    }

    tx.commit().map_err(|e| format!("提交导入事务失败：{e}"))?;

    Ok(ImportCommitResponse {
        group_id,
        files: batches_for_response,
        accounts_created,
        new_cash_events: plan.totals.new_cash_events,
        new_trades: plan.totals.new_trades,
        duplicate_rows: plan.totals.duplicate_rows,
        net_pnl_cents: plan.totals.net_pnl_cents,
    })
}

/* ----------------------------- rollback / list imports ----------------------------- */

pub fn rollback_import(conn: &mut Connection, group_id: &str) -> Result<RollbackResponse, String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启回滚事务失败：{e}"))?;
    let status: Option<String> = tx
        .query_row(
            "SELECT status FROM import_groups WHERE id = ?1",
            params![group_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取导入批次失败：{e}"))?;
    let Some(status) = status else {
        return Err(format!("导入记录不存在：{group_id}"));
    };
    if status == "rolled_back" {
        return Ok(RollbackResponse {
            removed_cash_events: 0,
            removed_trades: 0,
        });
    }
    let removed_cash = tx
        .execute(
            "DELETE FROM cash_events WHERE batch_id IN (SELECT id FROM import_batches WHERE group_id = ?1)",
            params![group_id],
        )
        .map_err(|e| format!("回滚流水失败：{e}"))? as i64;
    let removed_trades = tx
        .execute(
            "DELETE FROM trades WHERE batch_id IN (SELECT id FROM import_batches WHERE group_id = ?1)",
            params![group_id],
        )
        .map_err(|e| format!("回滚交易失败：{e}"))? as i64;
    let now = crate::util::now_iso();
    tx.execute(
        "UPDATE import_batches SET status = 'rolled_back', rolled_back_at = ?1 WHERE group_id = ?2",
        params![now, group_id],
    )
    .map_err(|e| format!("更新导入批次状态失败：{e}"))?;
    tx.execute(
        "UPDATE import_groups SET status = 'rolled_back', rolled_back_at = ?1 WHERE id = ?2",
        params![now, group_id],
    )
    .map_err(|e| format!("更新导入批次状态失败：{e}"))?;
    tx.commit().map_err(|e| format!("提交回滚事务失败：{e}"))?;
    Ok(RollbackResponse {
        removed_cash_events: removed_cash,
        removed_trades,
    })
}

fn batch_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ImportBatch> {
    let report_type_s: String = row.get(4)?;
    let summary_json: String = row.get(15)?;
    let account_name: Option<String> = row.get(16)?;
    let summary: ImportFileSummary =
        serde_json::from_str(&summary_json).unwrap_or_default();
    Ok(ImportBatch {
        id: row.get(0)?,
        group_id: row.get(1)?,
        file_name: row.get(2)?,
        file_hash: row.get(3)?,
        report_type: if report_type_s == "performance" {
            ReportType::Performance
        } else {
            ReportType::CashHistory
        },
        account_id: row.get(5)?,
        account_name,
        imported_at: row.get(6)?,
        period_start: row.get(7)?,
        period_end: row.get(8)?,
        row_count: row.get(9)?,
        new_count: row.get(10)?,
        duplicate_count: row.get(11)?,
        error_count: row.get(12)?,
        status: row.get(13)?,
        rolled_back_at: row.get(14)?,
        summary,
    })
}

const BATCH_SELECT: &str = "SELECT b.id, b.group_id, b.file_name, b.file_hash, b.report_type, b.account_id, b.imported_at, b.period_start, b.period_end, b.row_count, b.new_count, b.duplicate_count, b.error_count, b.status, b.rolled_back_at, b.summary_json, a.name FROM import_batches b LEFT JOIN accounts a ON a.id = b.account_id";

pub fn list_imports(conn: &Connection) -> Result<Vec<ImportGroup>, String> {
    let mut group_rows: Vec<(String, String, String)> = Vec::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, imported_at, status FROM import_groups ORDER BY imported_at DESC, id DESC")
            .map_err(|e| format!("读取导入记录失败：{e}"))?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })
            .map_err(|e| format!("读取导入记录失败：{e}"))?;
        for row in rows {
            group_rows.push(row.map_err(|e| format!("读取导入记录失败：{e}"))?);
        }
    }
    let mut out = Vec::new();
    for (group_id, imported_at, status) in group_rows {
        let mut stmt = conn
            .prepare(&format!(
                "{BATCH_SELECT} WHERE b.group_id = ?1 ORDER BY b.rowid ASC"
            ))
            .map_err(|e| format!("读取导入批次失败：{e}"))?;
        let rows = stmt
            .query_map(params![group_id], batch_from_row)
            .map_err(|e| format!("读取导入批次失败：{e}"))?;
        let mut files = Vec::new();
        for row in rows {
            files.push(row.map_err(|e| format!("读取导入批次失败：{e}"))?);
        }
        let totals = ImportGroupTotals {
            row_count: files.iter().map(|f| f.row_count).sum(),
            new_count: files.iter().map(|f| f.new_count).sum(),
            duplicate_count: files.iter().map(|f| f.duplicate_count).sum(),
            error_count: files.iter().map(|f| f.error_count).sum(),
        };
        out.push(ImportGroup {
            group_id,
            imported_at,
            status,
            files,
            totals,
        });
    }
    Ok(out)
}

pub fn list_batches_for_account(conn: &Connection, account_id: &str) -> Result<Vec<ImportBatch>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "{BATCH_SELECT}
             WHERE b.account_id = ?1
                OR b.id IN (SELECT batch_id FROM cash_events WHERE account_id = ?1)
                OR b.id IN (SELECT batch_id FROM trades WHERE account_id = ?1)
             ORDER BY b.imported_at DESC, b.rowid DESC"
        ))
        .map_err(|e| format!("读取账号导入记录失败：{e}"))?;
    let rows = stmt
        .query_map(params![account_id], batch_from_row)
        .map_err(|e| format!("读取账号导入记录失败：{e}"))?;
    let mut out = Vec::new();
    for row in rows {
        out.push(row.map_err(|e| format!("读取账号导入记录失败：{e}"))?);
    }
    Ok(out)
}

/// Keep schema version constant referenced so accidental imports don't warn.
pub fn schema_version() -> i64 {
    SCHEMA_VERSION
}
