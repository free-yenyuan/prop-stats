//! Accounting metrics, daily P&L, dashboard, account detail and ledger views.

use crate::import::list_batches_for_account;
use crate::models::*;
use crate::util::{
    apply_split, normalize_optional_date, round_div_half_away, today_iso, validate_date,
};
use rusqlite::{params, Connection};
use std::collections::{BTreeMap, HashMap, HashSet};

#[derive(Debug, Clone)]
struct AccountRec {
    id: String,
    firm_id: String,
    account_type_id: Option<String>,
    name: String,
    size_cents: i64,
    status: AccountStatus,
    opened_on: String,
    closed_on: Option<String>,
    notes: String,
    created_at: String,
}

#[derive(Debug, Clone)]
struct EventRec {
    account_id: String,
    external_id: String,
    occurred_at: String,
    trade_date: String,
    delta_cents: i64,
    amount_cents: i64,
    kind: String,
}

#[derive(Debug, Clone)]
struct TradeRec {
    id: String,
    account_id: String,
    batch_id: String,
    symbol: String,
    qty: i64,
    buy_fill_id: String,
    sell_fill_id: String,
    buy_price: String,
    sell_price: String,
    pnl_cents: i64,
    bought_at: String,
    sold_at: String,
    exit_at: String,
    duration_sec: i64,
    trade_date: String,
    matched_ledger: bool,
}

#[derive(Debug, Clone)]
struct ManualRec {
    id: String,
    account_id: String,
    trade_date: String,
    amount_cents: i64,
    note: String,
    created_at: String,
}

#[derive(Debug, Clone)]
struct CostRec {
    id: String,
    account_id: Option<String>,
    firm_id: Option<String>,
    category: CostCategory,
    amount_cents: i64,
    incurred_on: String,
    note: String,
    created_at: String,
}

#[derive(Debug, Clone)]
struct PayoutRec {
    id: String,
    account_id: String,
    requested_on: String,
    paid_on: Option<String>,
    gross_cents: i64,
    net_cents: Option<i64>,
    status: PayoutStatus,
    note: String,
    created_at: String,
}

#[derive(Debug, Clone)]
struct ImportMeta {
    id: String,
    imported_at: String,
    status: String,
    file_names: Vec<String>,
    account_id: Option<String>,
}

#[derive(Default, Clone)]
struct DayBuilder {
    gross: i64,
    commission: i64,
    adjustment: i64,
    manual: i64,
    other: i64,
    has_ledger: bool,
    has_manual: bool,
    has_trades: bool,
}

struct Dataset {
    firms: Vec<Firm>,
    account_types: Vec<AccountType>,
    accounts: Vec<AccountRec>,
    aliases: Vec<AccountAlias>,
    splits: Vec<SplitRate>,
    events: Vec<EventRec>,
    trades: Vec<TradeRec>,
    manual: Vec<ManualRec>,
    costs: Vec<CostRec>,
    payouts: Vec<PayoutRec>,
    imports_meta: Vec<ImportMeta>,
    account_map: HashMap<String, usize>,
    firm_map: HashMap<String, usize>,
    type_map: HashMap<String, usize>,
    splits_map: HashMap<String, Vec<SplitRate>>,
}

fn parse_status(s: &str) -> AccountStatus {
    AccountStatus::parse(s).unwrap_or(AccountStatus::Closed)
}

fn parse_source(s: &str) -> SplitSource {
    SplitSource::parse(s).unwrap_or(SplitSource::FirmDefault)
}

fn parse_cost_category(s: &str) -> CostCategory {
    CostCategory::parse(s).unwrap_or(CostCategory::Other)
}

fn parse_payout_status(s: &str) -> PayoutStatus {
    PayoutStatus::parse(s).unwrap_or(PayoutStatus::Pending)
}

fn in_range(date: &str, from: Option<&str>, to: Option<&str>) -> bool {
    if let Some(f) = from {
        if date < f {
            return false;
        }
    }
    if let Some(t) = to {
        if date > t {
            return false;
        }
    }
    true
}

fn cost_contribution(c: &CostRec) -> i64 {
    if c.category == CostCategory::Refund {
        -c.amount_cents
    } else {
        c.amount_cents
    }
}

impl Dataset {
    fn load(conn: &Connection) -> Result<Dataset, String> {
        let mut firms = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, name, default_split_bps, notes, created_at FROM firms ORDER BY created_at ASC, id ASC")
                .map_err(|e| format!("读取机构失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(Firm {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        default_split_bps: r.get(2)?,
                        notes: r.get(3)?,
                        created_at: r.get(4)?,
                    })
                })
                .map_err(|e| format!("读取机构失败：{e}"))?;
            for row in rows {
                firms.push(row.map_err(|e| format!("读取机构失败：{e}"))?);
            }
        }
        let mut account_types = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, firm_id, name, split_bps, sort_order, created_at FROM account_types ORDER BY sort_order ASC, created_at ASC, id ASC")
                .map_err(|e| format!("读取账号类型失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(AccountType {
                        id: r.get(0)?,
                        firm_id: r.get(1)?,
                        name: r.get(2)?,
                        split_bps: r.get(3)?,
                        sort_order: r.get(4)?,
                        created_at: r.get(5)?,
                    })
                })
                .map_err(|e| format!("读取账号类型失败：{e}"))?;
            for row in rows {
                account_types.push(row.map_err(|e| format!("读取账号类型失败：{e}"))?);
            }
        }
        let mut accounts = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, firm_id, account_type_id, name, size_cents, status, opened_on, closed_on, notes, created_at FROM accounts ORDER BY created_at ASC, id ASC")
                .map_err(|e| format!("读取账号失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    let status_s: String = r.get(5)?;
                    Ok(AccountRec {
                        id: r.get(0)?,
                        firm_id: r.get(1)?,
                        account_type_id: r.get(2)?,
                        name: r.get(3)?,
                        size_cents: r.get(4)?,
                        status: parse_status(&status_s),
                        opened_on: r.get(6)?,
                        closed_on: r.get(7)?,
                        notes: r.get(8)?,
                        created_at: r.get(9)?,
                    })
                })
                .map_err(|e| format!("读取账号失败：{e}"))?;
            for row in rows {
                accounts.push(row.map_err(|e| format!("读取账号失败：{e}"))?);
            }
        }
        let mut aliases = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, provider, external_id, label, created_at FROM account_aliases ORDER BY created_at ASC, id ASC")
                .map_err(|e| format!("读取账号别名失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(AccountAlias {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        provider: r.get(2)?,
                        external_id: r.get(3)?,
                        label: r.get(4)?,
                        created_at: r.get(5)?,
                    })
                })
                .map_err(|e| format!("读取账号别名失败：{e}"))?;
            for row in rows {
                aliases.push(row.map_err(|e| format!("读取账号别名失败：{e}"))?);
            }
        }
        let mut splits = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, effective_from, split_bps, source, created_at FROM account_split_rates ORDER BY effective_from ASC, id ASC")
                .map_err(|e| format!("读取分成记录失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    let source_s: String = r.get(4)?;
                    Ok(SplitRate {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        effective_from: r.get(2)?,
                        split_bps: r.get(3)?,
                        source: parse_source(&source_s),
                        created_at: r.get(5)?,
                    })
                })
                .map_err(|e| format!("读取分成记录失败：{e}"))?;
            for row in rows {
                splits.push(row.map_err(|e| format!("读取分成记录失败：{e}"))?);
            }
        }
        let mut events = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT account_id, external_id, occurred_at, trade_date, delta_cents, amount_cents, kind FROM cash_events ORDER BY occurred_at ASC, CAST(external_id AS INTEGER) ASC, id ASC")
                .map_err(|e| format!("读取资金流水失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(EventRec {
                        account_id: r.get(0)?,
                        external_id: r.get(1)?,
                        occurred_at: r.get(2)?,
                        trade_date: r.get(3)?,
                        delta_cents: r.get(4)?,
                        amount_cents: r.get(5)?,
                        kind: r.get(6)?,
                    })
                })
                .map_err(|e| format!("读取资金流水失败：{e}"))?;
            for row in rows {
                events.push(row.map_err(|e| format!("读取资金流水失败：{e}"))?);
            }
        }
        let mut trades = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, batch_id, symbol, qty, buy_fill_id, sell_fill_id, buy_price, sell_price, pnl_cents, bought_at, sold_at, exit_at, duration_sec, trade_date, matched_ledger FROM trades ORDER BY exit_at DESC, id DESC")
                .map_err(|e| format!("读取交易明细失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    let matched: i64 = r.get(15)?;
                    Ok(TradeRec {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        batch_id: r.get(2)?,
                        symbol: r.get(3)?,
                        qty: r.get(4)?,
                        buy_fill_id: r.get(5)?,
                        sell_fill_id: r.get(6)?,
                        buy_price: r.get(7)?,
                        sell_price: r.get(8)?,
                        pnl_cents: r.get(9)?,
                        bought_at: r.get(10)?,
                        sold_at: r.get(11)?,
                        exit_at: r.get(12)?,
                        duration_sec: r.get(13)?,
                        trade_date: r.get(14)?,
                        matched_ledger: matched != 0,
                    })
                })
                .map_err(|e| format!("读取交易明细失败：{e}"))?;
            for row in rows {
                trades.push(row.map_err(|e| format!("读取交易明细失败：{e}"))?);
            }
        }
        let mut manual = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, trade_date, amount_cents, note, created_at FROM manual_pnl_entries ORDER BY trade_date DESC, created_at DESC, id DESC")
                .map_err(|e| format!("读取手工盈亏失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(ManualRec {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        trade_date: r.get(2)?,
                        amount_cents: r.get(3)?,
                        note: r.get(4)?,
                        created_at: r.get(5)?,
                    })
                })
                .map_err(|e| format!("读取手工盈亏失败：{e}"))?;
            for row in rows {
                manual.push(row.map_err(|e| format!("读取手工盈亏失败：{e}"))?);
            }
        }
        let mut costs = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, firm_id, category, amount_cents, incurred_on, note, created_at FROM costs ORDER BY incurred_on DESC, created_at DESC, id DESC")
                .map_err(|e| format!("读取成本失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    let cat_s: String = r.get(3)?;
                    Ok(CostRec {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        firm_id: r.get(2)?,
                        category: parse_cost_category(&cat_s),
                        amount_cents: r.get(4)?,
                        incurred_on: r.get(5)?,
                        note: r.get(6)?,
                        created_at: r.get(7)?,
                    })
                })
                .map_err(|e| format!("读取成本失败：{e}"))?;
            for row in rows {
                costs.push(row.map_err(|e| format!("读取成本失败：{e}"))?);
            }
        }
        let mut payouts = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, account_id, requested_on, paid_on, gross_cents, net_cents, status, note, created_at FROM payouts ORDER BY requested_on DESC, created_at DESC, id DESC")
                .map_err(|e| format!("读取出金失败：{e}"))?;
            let rows = stmt
                .query_map([], |r| {
                    let status_s: String = r.get(6)?;
                    Ok(PayoutRec {
                        id: r.get(0)?,
                        account_id: r.get(1)?,
                        requested_on: r.get(2)?,
                        paid_on: r.get(3)?,
                        gross_cents: r.get(4)?,
                        net_cents: r.get(5)?,
                        status: parse_payout_status(&status_s),
                        note: r.get(7)?,
                        created_at: r.get(8)?,
                    })
                })
                .map_err(|e| format!("读取出金失败：{e}"))?;
            for row in rows {
                payouts.push(row.map_err(|e| format!("读取出金失败：{e}"))?);
            }
        }
        let mut imports_meta = Vec::new();
        {
            let mut stmt = conn
                .prepare("SELECT id, imported_at, status FROM import_groups ORDER BY imported_at DESC, id DESC")
                .map_err(|e| format!("读取导入记录失败：{e}"))?;
            let groups: Vec<(String, String, String)> = {
                let rows = stmt
                    .query_map([], |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                        ))
                    })
                    .map_err(|e| format!("读取导入记录失败：{e}"))?;
                let mut v = Vec::new();
                for row in rows {
                    v.push(row.map_err(|e| format!("读取导入记录失败：{e}"))?);
                }
                v
            };
            for (id, imported_at, status) in groups {
                let mut fstmt = conn
                    .prepare("SELECT file_name, account_id FROM import_batches WHERE group_id = ?1 ORDER BY rowid ASC")
                    .map_err(|e| format!("读取导入批次失败：{e}"))?;
                let rows = fstmt
                    .query_map(params![id], |r| {
                        Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
                    })
                    .map_err(|e| format!("读取导入批次失败：{e}"))?;
                let mut file_names = Vec::new();
                let mut account_id = None;
                for row in rows {
                    let (name, acct) = row.map_err(|e| format!("读取导入批次失败：{e}"))?;
                    file_names.push(name);
                    if account_id.is_none() {
                        account_id = acct;
                    }
                }
                imports_meta.push(ImportMeta {
                    id,
                    imported_at,
                    status,
                    file_names,
                    account_id,
                });
            }
        }

        let mut account_map = HashMap::new();
        for (i, a) in accounts.iter().enumerate() {
            account_map.insert(a.id.clone(), i);
        }
        let mut firm_map = HashMap::new();
        for (i, f) in firms.iter().enumerate() {
            firm_map.insert(f.id.clone(), i);
        }
        let mut type_map = HashMap::new();
        for (i, t) in account_types.iter().enumerate() {
            type_map.insert(t.id.clone(), i);
        }
        let mut splits_map: HashMap<String, Vec<SplitRate>> = HashMap::new();
        for s in &splits {
            splits_map.entry(s.account_id.clone()).or_default().push(s.clone());
        }

        Ok(Dataset {
            firms,
            account_types,
            accounts,
            aliases,
            splits,
            events,
            trades,
            manual,
            costs,
            payouts,
            imports_meta,
            account_map,
            firm_map,
            type_map,
            splits_map,
        })
    }

    fn resolve_rate_from_rows(rows: &[SplitRate], date: &str) -> Option<(i64, SplitSource)> {
        if rows.is_empty() {
            return None;
        }
        let eff = rows
            .iter()
            .filter(|r| r.effective_from.as_str() <= date)
            .max_by(|a, b| a.effective_from.cmp(&b.effective_from).then(a.id.cmp(&b.id)));
        let chosen = eff.or_else(|| rows.iter().min_by(|a, b| a.effective_from.cmp(&b.effective_from).then(a.id.cmp(&b.id))));
        chosen.map(|r| (r.split_bps, r.source))
    }

    fn default_split(&self, account_id: &str) -> (i64, SplitSource) {
        if let Some(&idx) = self.account_map.get(account_id) {
            let acc = &self.accounts[idx];
            if let Some(tid) = &acc.account_type_id {
                if let Some(&tidx) = self.type_map.get(tid) {
                    if let Some(bps) = self.account_types[tidx].split_bps {
                        return (bps, SplitSource::AccountType);
                    }
                }
            }
            if let Some(&fidx) = self.firm_map.get(&acc.firm_id) {
                return (self.firms[fidx].default_split_bps, SplitSource::FirmDefault);
            }
        }
        (0, SplitSource::FirmDefault)
    }

    fn rate_for(&self, account_id: &str, date: &str) -> (i64, SplitSource) {
        if let Some(rows) = self.splits_map.get(account_id) {
            if let Some(r) = Self::resolve_rate_from_rows(rows, date) {
                return r;
            }
        }
        self.default_split(account_id)
    }

    fn account_basic(&self, account_id: &str) -> Result<AccountBasic, String> {
        let &idx = self
            .account_map
            .get(account_id)
            .ok_or_else(|| format!("账号不存在：{account_id}"))?;
        let acc = &self.accounts[idx];
        let firm_name = self
            .firm_map
            .get(&acc.firm_id)
            .map(|&i| self.firms[i].name.clone())
            .unwrap_or_default();
        let account_type_name = acc
            .account_type_id
            .as_ref()
            .and_then(|tid| self.type_map.get(tid))
            .map(|&i| self.account_types[i].name.clone());
        let aliases: Vec<AccountAlias> = self
            .aliases
            .iter()
            .filter(|a| a.account_id == account_id)
            .cloned()
            .collect();
        let (current_split_bps, current_split_source) = self.rate_for(account_id, &today_iso());
        Ok(AccountBasic {
            id: acc.id.clone(),
            firm_id: acc.firm_id.clone(),
            firm_name,
            account_type_id: acc.account_type_id.clone(),
            account_type_name,
            name: acc.name.clone(),
            size_cents: acc.size_cents,
            status: acc.status,
            opened_on: acc.opened_on.clone(),
            closed_on: acc.closed_on.clone(),
            notes: acc.notes.clone(),
            created_at: acc.created_at.clone(),
            current_split_bps,
            current_split_source,
            aliases,
        })
    }

    fn account_daily_rows(&self, account_id: &str) -> Vec<DailyPnlRow> {
        let mut builders: BTreeMap<String, DayBuilder> = BTreeMap::new();
        let mut coverage_min: Option<String> = None;
        let mut coverage_max: Option<String> = None;
        for ev in self.events.iter().filter(|e| e.account_id == account_id) {
            // Coverage is min/max trade_date over all committed cash events.
            coverage_min = Some(match &coverage_min {
                Some(s) if s <= &ev.trade_date => s.clone(),
                _ => ev.trade_date.clone(),
            });
            coverage_max = Some(match &coverage_max {
                Some(s) if s >= &ev.trade_date => s.clone(),
                _ => ev.trade_date.clone(),
            });
            let kind = CashEventKind::parse(&ev.kind).unwrap_or(CashEventKind::Ignore);
            if !kind.contributes_pnl() {
                continue;
            }
            let b = builders.entry(ev.trade_date.clone()).or_default();
            match kind {
                CashEventKind::TradePnl => b.gross += ev.delta_cents,
                CashEventKind::Commission => b.commission += ev.delta_cents,
                CashEventKind::Adjustment => b.adjustment += ev.delta_cents,
                CashEventKind::OtherFee | CashEventKind::OtherIncome => b.other += ev.delta_cents,
                _ => {}
            }
            b.has_ledger = true;
        }
        for m in self.manual.iter().filter(|m| m.account_id == account_id) {
            let b = builders.entry(m.trade_date.clone()).or_default();
            b.manual += m.amount_cents;
            b.has_manual = true;
        }
        for t in self.trades.iter().filter(|t| t.account_id == account_id) {
            let covered = match (&coverage_min, &coverage_max) {
                (Some(min), Some(max)) => t.trade_date.as_str() >= min.as_str() && t.trade_date.as_str() <= max.as_str(),
                _ => false,
            };
            if covered {
                continue;
            }
            let b = builders.entry(t.trade_date.clone()).or_default();
            b.gross += t.pnl_cents;
            b.has_trades = true;
        }
        let mut out = Vec::new();
        for (date, b) in builders {
            if !(b.has_ledger || b.has_manual || b.has_trades) {
                continue;
            }
            let pre = b.gross + b.commission + b.adjustment + b.manual + b.other;
            let (bps, _src) = self.rate_for(account_id, &date);
            let after = apply_split(pre, bps);
            let mut sources = Vec::new();
            if b.has_ledger {
                sources.push(PnlSource::Ledger);
            }
            if b.has_trades {
                sources.push(PnlSource::Trades);
            }
            if b.has_manual {
                sources.push(PnlSource::Manual);
            }
            out.push(DailyPnlRow {
                date,
                pre_split_cents: pre,
                after_split_cents: after,
                gross_trade_pnl_cents: b.gross,
                commission_cents: b.commission,
                adjustment_cents: b.adjustment,
                manual_pnl_cents: b.manual,
                other_cents: b.other,
                effective_split_bps: Some(bps),
                is_estimated: b.has_trades,
                sources,
                account_id: Some(account_id.to_string()),
            });
        }
        out
    }

    fn aggregated_daily_rows(&self, from: Option<&str>, to: Option<&str>) -> Vec<DailyPnlRow> {
        struct Agg {
            pre: i64,
            after: i64,
            gross: i64,
            commission: i64,
            adjustment: i64,
            manual: i64,
            other: i64,
            has_ledger: bool,
            has_trades: bool,
            has_manual: bool,
        }
        impl Default for Agg {
            fn default() -> Self {
                Agg {
                    pre: 0,
                    after: 0,
                    gross: 0,
                    commission: 0,
                    adjustment: 0,
                    manual: 0,
                    other: 0,
                    has_ledger: false,
                    has_trades: false,
                    has_manual: false,
                }
            }
        }
        let mut map: BTreeMap<String, Agg> = BTreeMap::new();
        for acc in &self.accounts {
            for row in self.account_daily_rows(&acc.id) {
                if !in_range(&row.date, from, to) {
                    continue;
                }
                let a = map.entry(row.date.clone()).or_default();
                a.pre += row.pre_split_cents;
                a.after += row.after_split_cents;
                a.gross += row.gross_trade_pnl_cents;
                a.commission += row.commission_cents;
                a.adjustment += row.adjustment_cents;
                a.manual += row.manual_pnl_cents;
                a.other += row.other_cents;
                for s in &row.sources {
                    match s {
                        PnlSource::Ledger => a.has_ledger = true,
                        PnlSource::Trades => a.has_trades = true,
                        PnlSource::Manual => a.has_manual = true,
                    }
                }
            }
        }
        map.into_iter()
            .map(|(date, a)| {
                let mut sources = Vec::new();
                if a.has_ledger {
                    sources.push(PnlSource::Ledger);
                }
                if a.has_trades {
                    sources.push(PnlSource::Trades);
                }
                if a.has_manual {
                    sources.push(PnlSource::Manual);
                }
                DailyPnlRow {
                    date,
                    pre_split_cents: a.pre,
                    after_split_cents: a.after,
                    gross_trade_pnl_cents: a.gross,
                    commission_cents: a.commission,
                    adjustment_cents: a.adjustment,
                    manual_pnl_cents: a.manual,
                    other_cents: a.other,
                    effective_split_bps: None,
                    is_estimated: a.has_trades,
                    sources,
                    account_id: None,
                }
            })
            .collect()
    }

    fn costs_total(&self, from: Option<&str>, to: Option<&str>, account_id: Option<&str>) -> i64 {
        self.costs
            .iter()
            .filter(|c| match account_id {
                Some(a) => c.account_id.as_deref() == Some(a),
                None => true,
            })
            .filter(|c| in_range(&c.incurred_on, from, to))
            .map(cost_contribution)
            .sum()
    }

    fn payout_metrics(
        &self,
        from: Option<&str>,
        to: Option<&str>,
        account_id: Option<&str>,
    ) -> (i64, i64, i64) {
        let mut paid_out = 0i64;
        let mut paid_gross = 0i64;
        let mut pending_out = 0i64;
        for p in &self.payouts {
            if let Some(a) = account_id {
                if p.account_id != a {
                    continue;
                }
            }
            match p.status {
                PayoutStatus::Paid => {
                    if let Some(paid_on) = &p.paid_on {
                        if in_range(paid_on, from, to) {
                            paid_out += p.net_cents.unwrap_or(0);
                            paid_gross += p.gross_cents;
                        }
                    }
                }
                PayoutStatus::Pending => {
                    if in_range(&p.requested_on, from, to) {
                        pending_out += p.gross_cents;
                    }
                }
                PayoutStatus::Cancelled => {}
            }
        }
        (paid_out, paid_gross, pending_out)
    }

    fn summary_from_daily(
        &self,
        daily: &[DailyPnlRow],
        from: Option<String>,
        to: Option<String>,
        account_id: Option<&str>,
    ) -> MetricSummary {
        let mut gross = 0i64;
        let mut commission = 0i64;
        let mut adjustment = 0i64;
        let mut manual = 0i64;
        let mut other = 0i64;
        let mut pre = 0i64;
        let mut after = 0i64;
        let mut profitable = 0i64;
        let mut loss = 0i64;
        let mut has_estimated = false;
        for row in daily {
            gross += row.gross_trade_pnl_cents;
            commission += row.commission_cents;
            adjustment += row.adjustment_cents;
            manual += row.manual_pnl_cents;
            other += row.other_cents;
            pre += row.pre_split_cents;
            after += row.after_split_cents;
            if row.pre_split_cents > 0 {
                profitable += 1;
            } else if row.pre_split_cents < 0 {
                loss += 1;
            }
            if row.is_estimated {
                has_estimated = true;
            }
        }
        let from_ref = from.as_deref();
        let to_ref = to.as_deref();
        let total_costs = self.costs_total(from_ref, to_ref, account_id);
        let (paid_out, paid_gross, pending_out) = self.payout_metrics(from_ref, to_ref, account_id);
        MetricSummary {
            from,
            to,
            total_costs_cents: total_costs,
            paid_out_cents: paid_out,
            pending_out_cents: pending_out,
            cash_net_cents: paid_out - total_costs,
            paid_out_gross_cents: paid_gross,
            gross_trade_pnl_cents: gross,
            commission_cents: commission,
            adjustment_cents: adjustment,
            manual_pnl_cents: manual,
            other_cents: other,
            pre_split_pnl_cents: pre,
            after_split_pnl_cents: after,
            pre_split_net_cents: pre - total_costs,
            after_split_net_cents: after - total_costs,
            trading_days: daily.len() as i64,
            profitable_days: profitable,
            loss_days: loss,
            has_estimated_days: has_estimated,
        }
    }

    fn account_summary_internal(&self, account_id: &str) -> Result<AccountSummary, String> {
        let basic = self.account_basic(account_id)?;
        let daily = self.account_daily_rows(account_id);
        let summary = self.summary_from_daily(&daily, None, None, Some(account_id));
        let mut latest_balance_cents = None;
        let mut latest_balance_date = None;
        let mut latest_event: Option<&EventRec> = None;
        for ev in self.events.iter().filter(|e| e.account_id == account_id) {
            let replace = match latest_event {
                None => true,
                Some(prev) => {
                    let a = (&ev.occurred_at, ev.external_id.parse::<i64>().unwrap_or(-1), &ev.external_id);
                    let b = (&prev.occurred_at, prev.external_id.parse::<i64>().unwrap_or(-1), &prev.external_id);
                    a > b
                }
            };
            if replace {
                latest_event = Some(ev);
            }
        }
        if let Some(ev) = latest_event {
            latest_balance_cents = Some(ev.amount_cents);
            latest_balance_date = Some(ev.trade_date.clone());
        }
        let account_trades: Vec<&TradeRec> = self.trades.iter().filter(|t| t.account_id == account_id).collect();
        let trade_count = account_trades.len() as i64;
        let win_trade_count = account_trades.iter().filter(|t| t.pnl_cents > 0).count() as i64;
        let mut last_activity: Option<String> = None;
        let mut consider = |d: &str| {
            last_activity = Some(match &last_activity {
                Some(cur) if cur.as_str() >= d => cur.clone(),
                _ => d.to_string(),
            });
        };
        if let Some(last) = daily.last() {
            consider(&last.date);
        }
        for c in self.costs.iter().filter(|c| c.account_id.as_deref() == Some(account_id)) {
            consider(&c.incurred_on);
        }
        for p in self.payouts.iter().filter(|p| p.account_id == account_id) {
            consider(&p.requested_on);
            if let Some(paid_on) = &p.paid_on {
                consider(paid_on);
            }
        }
        for t in &account_trades {
            consider(&t.trade_date);
        }
        for m in self.manual.iter().filter(|m| m.account_id == account_id) {
            consider(&m.trade_date);
        }
        Ok(AccountSummary {
            basic,
            summary,
            latest_balance_cents,
            latest_balance_date,
            trade_count,
            win_trade_count,
            last_activity_date: last_activity,
        })
    }

    fn cost_entry(&self, c: &CostRec) -> CostEntry {
        let account_name = c
            .account_id
            .as_ref()
            .and_then(|id| self.account_map.get(id))
            .map(|&i| self.accounts[i].name.clone());
        let firm_name = c
            .firm_id
            .as_ref()
            .and_then(|id| self.firm_map.get(id))
            .map(|&i| self.firms[i].name.clone());
        CostEntry {
            id: c.id.clone(),
            account_id: c.account_id.clone(),
            firm_id: c.firm_id.clone(),
            account_name,
            firm_name,
            category: c.category,
            amount_cents: c.amount_cents,
            incurred_on: c.incurred_on.clone(),
            note: c.note.clone(),
            created_at: c.created_at.clone(),
        }
    }

    fn payout_entry(&self, p: &PayoutRec) -> PayoutEntry {
        let (account_name, firm_id, firm_name) = match self.account_map.get(&p.account_id) {
            Some(&i) => {
                let acc = &self.accounts[i];
                let fname = self
                    .firm_map
                    .get(&acc.firm_id)
                    .map(|&fi| self.firms[fi].name.clone())
                    .unwrap_or_default();
                (acc.name.clone(), acc.firm_id.clone(), fname)
            }
            None => (String::new(), String::new(), String::new()),
        };
        let rate_date = p.paid_on.as_deref().unwrap_or(&p.requested_on);
        let (bps, _src) = self.rate_for(&p.account_id, rate_date);
        let expected_net_cents = apply_split(p.gross_cents, bps);
        let actual_ratio_bps = if p.status == PayoutStatus::Paid {
            p.net_cents.map(|net| {
                round_div_half_away(net as i128 * 10000, p.gross_cents as i128)
            })
        } else {
            None
        };
        PayoutEntry {
            id: p.id.clone(),
            account_id: p.account_id.clone(),
            account_name,
            firm_id,
            firm_name,
            requested_on: p.requested_on.clone(),
            paid_on: p.paid_on.clone(),
            gross_cents: p.gross_cents,
            net_cents: p.net_cents,
            status: p.status,
            note: p.note.clone(),
            created_at: p.created_at.clone(),
            expected_net_cents,
            expected_split_bps: bps,
            actual_ratio_bps,
        }
    }

    fn manual_entry(&self, m: &ManualRec) -> ManualPnlEntry {
        let account_name = self
            .account_map
            .get(&m.account_id)
            .map(|&i| self.accounts[i].name.clone())
            .unwrap_or_default();
        ManualPnlEntry {
            id: m.id.clone(),
            account_id: m.account_id.clone(),
            account_name,
            trade_date: m.trade_date.clone(),
            amount_cents: m.amount_cents,
            note: m.note.clone(),
            created_at: m.created_at.clone(),
        }
    }

    fn trade_row(t: &TradeRec) -> TradeRow {
        TradeRow {
            id: t.id.clone(),
            account_id: t.account_id.clone(),
            batch_id: t.batch_id.clone(),
            symbol: t.symbol.clone(),
            qty: t.qty,
            buy_fill_id: t.buy_fill_id.clone(),
            sell_fill_id: t.sell_fill_id.clone(),
            buy_price: t.buy_price.clone(),
            sell_price: t.sell_price.clone(),
            pnl_cents: t.pnl_cents,
            bought_at: t.bought_at.clone(),
            sold_at: t.sold_at.clone(),
            exit_at: t.exit_at.clone(),
            duration_sec: t.duration_sec,
            trade_date: t.trade_date.clone(),
            matched_ledger: t.matched_ledger,
        }
    }
}

/* ----------------------------- public API ----------------------------- */

pub fn account_summary(conn: &Connection, account_id: &str) -> Result<AccountSummary, String> {
    let ds = Dataset::load(conn)?;
    ds.account_summary_internal(account_id)
}

pub fn list_accounts(conn: &Connection) -> Result<Vec<AccountSummary>, String> {
    let ds = Dataset::load(conn)?;
    let mut out = Vec::new();
    for acc in &ds.accounts {
        out.push(ds.account_summary_internal(&acc.id)?);
    }
    Ok(out)
}

pub fn get_account_detail(conn: &Connection, account_id: &str) -> Result<AccountDetail, String> {
    let ds = Dataset::load(conn)?;
    let account = ds.account_summary_internal(account_id)?;
    let &idx = ds
        .account_map
        .get(account_id)
        .ok_or_else(|| format!("账号不存在：{account_id}"))?;
    let acc = &ds.accounts[idx];
    let firm = ds
        .firm_map
        .get(&acc.firm_id)
        .map(|&i| ds.firms[i].clone())
        .ok_or_else(|| "账号所属机构不存在".to_string())?;
    let account_type = acc
        .account_type_id
        .as_ref()
        .and_then(|tid| ds.type_map.get(tid))
        .map(|&i| ds.account_types[i].clone());
    let mut split_rates: Vec<SplitRate> = ds
        .splits
        .iter()
        .filter(|s| s.account_id == account_id)
        .cloned()
        .collect();
    split_rates.sort_by(|a, b| a.effective_from.cmp(&b.effective_from).then(a.id.cmp(&b.id)));
    let daily_pnl = ds.account_daily_rows(account_id);
    let costs: Vec<CostEntry> = ds
        .costs
        .iter()
        .filter(|c| c.account_id.as_deref() == Some(account_id))
        .map(|c| ds.cost_entry(c))
        .collect();
    let payouts: Vec<PayoutEntry> = ds
        .payouts
        .iter()
        .filter(|p| p.account_id == account_id)
        .map(|p| ds.payout_entry(p))
        .collect();
    let manual_pnl: Vec<ManualPnlEntry> = ds
        .manual
        .iter()
        .filter(|m| m.account_id == account_id)
        .map(|m| ds.manual_entry(m))
        .collect();
    let trades: Vec<TradeRow> = ds
        .trades
        .iter()
        .filter(|t| t.account_id == account_id)
        .map(Dataset::trade_row)
        .collect();
    let imports = list_batches_for_account(conn, account_id)?;
    let mut stmt = conn
        .prepare("SELECT id, account_id, status, changed_at FROM account_status_history WHERE account_id = ?1 ORDER BY changed_at DESC, id DESC")
        .map_err(|e| format!("读取状态历史失败：{e}"))?;
    let rows = stmt
        .query_map(params![account_id], |r| {
            let status_s: String = r.get(2)?;
            Ok(StatusHistoryEntry {
                id: r.get(0)?,
                account_id: r.get(1)?,
                status: parse_status(&status_s),
                changed_at: r.get(3)?,
            })
        })
        .map_err(|e| format!("读取状态历史失败：{e}"))?;
    let mut status_history = Vec::new();
    for row in rows {
        status_history.push(row.map_err(|e| format!("读取状态历史失败：{e}"))?);
    }
    Ok(AccountDetail {
        account,
        firm,
        account_type,
        split_rates,
        daily_pnl,
        costs,
        payouts,
        manual_pnl,
        trades,
        imports,
        status_history,
    })
}

pub fn get_bootstrap(conn: &Connection) -> Result<BootstrapResponse, String> {
    let ds = Dataset::load(conn)?;
    let mut accounts = Vec::new();
    for acc in &ds.accounts {
        accounts.push(ds.account_basic(&acc.id)?);
    }
    let active_accounts = accounts.iter().filter(|a| a.status.is_active()).count() as i64;
    let import_groups: i64 = conn
        .query_row("SELECT COUNT(*) FROM import_groups", [], |r| r.get(0))
        .map_err(|e| format!("读取导入记录失败：{e}"))?;
    Ok(BootstrapResponse {
        firms: ds.firms.clone(),
        account_types: ds.account_types.clone(),
        accounts,
        counts: BootstrapCounts {
            accounts: ds.accounts.len() as i64,
            active_accounts,
            costs: ds.costs.len() as i64,
            payouts: ds.payouts.len() as i64,
            import_groups,
        },
    })
}

pub fn list_cash_ledger(conn: &Connection) -> Result<CashLedgerResponse, String> {
    let ds = Dataset::load(conn)?;
    Ok(CashLedgerResponse {
        costs: ds.costs.iter().map(|c| ds.cost_entry(c)).collect(),
        payouts: ds.payouts.iter().map(|p| ds.payout_entry(p)).collect(),
    })
}

pub fn list_manual_pnl(conn: &Connection, account_id: Option<&str>) -> Result<Vec<ManualPnlEntry>, String> {
    let ds = Dataset::load(conn)?;
    let filter = account_id.map(|s| s.trim()).filter(|s| !s.is_empty());
    Ok(ds
        .manual
        .iter()
        .filter(|m| match filter {
            Some(a) => m.account_id == a,
            None => true,
        })
        .map(|m| ds.manual_entry(m))
        .collect())
}

fn validate_dashboard_range(req: &DashboardRequest) -> Result<(Option<String>, Option<String>), String> {
    let from = normalize_optional_date(req.from.clone(), "开始日期")?;
    let to = normalize_optional_date(req.to.clone(), "结束日期")?;
    if let (Some(f), Some(t)) = (&from, &to) {
        if f > t {
            return Err("开始日期不能晚于结束日期".to_string());
        }
    }
    Ok((from, to))
}

pub fn get_dashboard(conn: &Connection, req: &DashboardRequest) -> Result<DashboardResponse, String> {
    let ds = Dataset::load(conn)?;
    let (from, to) = validate_dashboard_range(req)?;
    let from_ref = from.as_deref();
    let to_ref = to.as_deref();

    let daily_pnl = ds.aggregated_daily_rows(from_ref, to_ref);
    let summary = ds.summary_from_daily(&daily_pnl, from.clone(), to.clone(), None);

    // Cash flows: net costs and paid net payouts per date.
    let mut cash_map: BTreeMap<String, (i64, i64)> = BTreeMap::new();
    for c in &ds.costs {
        if in_range(&c.incurred_on, from_ref, to_ref) {
            let e = cash_map.entry(c.incurred_on.clone()).or_default();
            e.0 += cost_contribution(c);
        }
    }
    for p in &ds.payouts {
        if p.status == PayoutStatus::Paid {
            if let Some(paid_on) = &p.paid_on {
                if in_range(paid_on, from_ref, to_ref) {
                    let e = cash_map.entry(paid_on.clone()).or_default();
                    e.1 += p.net_cents.unwrap_or(0);
                }
            }
        }
    }
    let cash_flows: Vec<CashFlowRow> = cash_map
        .into_iter()
        .map(|(date, (costs_cents, payouts_cents))| CashFlowRow {
            date,
            costs_cents,
            payouts_cents,
            net_cents: payouts_cents - costs_cents,
        })
        .collect();

    // Firm breakdown.
    let mut firms_breakdown = Vec::new();
    for firm in &ds.firms {
        let firm_accounts: Vec<&AccountRec> = ds.accounts.iter().filter(|a| a.firm_id == firm.id).collect();
        let account_count = firm_accounts.len() as i64;
        let active_account_count = firm_accounts.iter().filter(|a| a.status.is_active()).count() as i64;
        let total_costs_cents: i64 = ds
            .costs
            .iter()
            .filter(|c| {
                if in_range(&c.incurred_on, from_ref, to_ref) {
                    if c.firm_id.as_deref() == Some(firm.id.as_str()) {
                        return true;
                    }
                    if let Some(aid) = &c.account_id {
                        return ds
                            .account_map
                            .get(aid)
                            .map(|&i| ds.accounts[i].firm_id == firm.id)
                            .unwrap_or(false);
                    }
                }
                false
            })
            .map(cost_contribution)
            .sum();
        let firm_account_ids: HashSet<&str> = firm_accounts.iter().map(|a| a.id.as_str()).collect();
        let mut paid_out = 0i64;
        let mut pending_out = 0i64;
        for p in &ds.payouts {
            if !firm_account_ids.contains(p.account_id.as_str()) {
                continue;
            }
            match p.status {
                PayoutStatus::Paid => {
                    if let Some(paid_on) = &p.paid_on {
                        if in_range(paid_on, from_ref, to_ref) {
                            paid_out += p.net_cents.unwrap_or(0);
                        }
                    }
                }
                PayoutStatus::Pending => {
                    if in_range(&p.requested_on, from_ref, to_ref) {
                        pending_out += p.gross_cents;
                    }
                }
                PayoutStatus::Cancelled => {}
            }
        }
        let mut pre = 0i64;
        let mut after = 0i64;
        for a in &firm_accounts {
            for row in ds.account_daily_rows(&a.id) {
                if in_range(&row.date, from_ref, to_ref) {
                    pre += row.pre_split_cents;
                    after += row.after_split_cents;
                }
            }
        }
        firms_breakdown.push(FirmBreakdown {
            firm_id: firm.id.clone(),
            name: firm.name.clone(),
            account_count,
            active_account_count,
            total_costs_cents,
            paid_out_cents: paid_out,
            pending_out_cents: pending_out,
            cash_net_cents: paid_out - total_costs_cents,
            pre_split_pnl_cents: pre,
            after_split_pnl_cents: after,
        });
    }

    // Account summaries (lifetime).
    let mut accounts = Vec::new();
    for acc in &ds.accounts {
        accounts.push(ds.account_summary_internal(&acc.id)?);
    }

    // Recent activity.
    let mut activity: Vec<(String, String, ActivityItem)> = Vec::new();
    for imp in &ds.imports_meta {
        let date: String = imp.imported_at.chars().take(10).collect();
        let detail = if imp.file_names.is_empty() {
            "Tradovate".to_string()
        } else {
            imp.file_names.join("、")
        };
        let title = if imp.status == "rolled_back" {
            "已回滚导入".to_string()
        } else {
            "导入 Tradovate 报表".to_string()
        };
        activity.push((
            date.clone(),
            imp.imported_at.clone(),
            ActivityItem {
                id: imp.id.clone(),
                kind: "import".to_string(),
                title,
                detail,
                date,
                amount_cents: None,
                account_id: imp.account_id.clone(),
            },
        ));
    }
    for p in &ds.payouts {
        let entry = ds.payout_entry(p);
        let date = p.paid_on.clone().unwrap_or_else(|| p.requested_on.clone());
        let title = match p.status {
            PayoutStatus::Pending => "申请出金",
            PayoutStatus::Paid => "出金到账",
            PayoutStatus::Cancelled => "出金已取消",
        }
        .to_string();
        let detail = if p.note.trim().is_empty() {
            entry.account_name.clone()
        } else {
            format!("{} · {}", entry.account_name, p.note.trim())
        };
        let amount_cents = Some(match p.status {
            PayoutStatus::Paid => p.net_cents.unwrap_or(p.gross_cents),
            _ => p.gross_cents,
        });
        activity.push((
            date.clone(),
            p.created_at.clone(),
            ActivityItem {
                id: p.id.clone(),
                kind: "payout".to_string(),
                title,
                detail,
                date,
                amount_cents,
                account_id: Some(p.account_id.clone()),
            },
        ));
    }
    for c in &ds.costs {
        let entry = ds.cost_entry(c);
        let detail = match (&entry.account_name, &entry.firm_name) {
            (Some(a), _) if p_note_has(&c.note) => format!("{} · {}", a, c.note.trim()),
            (Some(a), _) => a.clone(),
            (None, Some(f)) if p_note_has(&c.note) => format!("{} · {}", f, c.note.trim()),
            (None, Some(f)) => f.clone(),
            _ => String::new(),
        };
        let amount = if c.category == CostCategory::Refund {
            -c.amount_cents
        } else {
            c.amount_cents
        };
        activity.push((
            c.incurred_on.clone(),
            c.created_at.clone(),
            ActivityItem {
                id: c.id.clone(),
                kind: "cost".to_string(),
                title: c.category.label().to_string(),
                detail,
                date: c.incurred_on.clone(),
                amount_cents: Some(amount),
                account_id: c.account_id.clone(),
            },
        ));
    }
    for acc in &ds.accounts {
        let basic = ds.account_basic(&acc.id)?;
        activity.push((
            acc.opened_on.clone(),
            acc.created_at.clone(),
            ActivityItem {
                id: acc.id.clone(),
                kind: "account".to_string(),
                title: "新建账号".to_string(),
                detail: format!("{} · {}", basic.firm_name, acc.name),
                date: acc.opened_on.clone(),
                amount_cents: None,
                account_id: Some(acc.id.clone()),
            },
        ));
    }
    for m in &ds.manual {
        let entry = ds.manual_entry(m);
        let detail = if m.note.trim().is_empty() {
            entry.account_name.clone()
        } else {
            format!("{} · {}", entry.account_name, m.note.trim())
        };
        activity.push((
            m.trade_date.clone(),
            m.created_at.clone(),
            ActivityItem {
                id: m.id.clone(),
                kind: "manual_pnl".to_string(),
                title: "手工盈亏".to_string(),
                detail,
                date: m.trade_date.clone(),
                amount_cents: Some(m.amount_cents),
                account_id: Some(m.account_id.clone()),
            },
        ));
    }
    activity.retain(|(date, _, _)| in_range(date, from_ref, to_ref));
    activity.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)).then(b.2.id.cmp(&a.2.id)));
    let recent_activity: Vec<ActivityItem> = activity.into_iter().take(20).map(|x| x.2).collect();

    // Data range across all financial activity (unfiltered).
    let mut data_start: Option<String> = None;
    let mut data_end: Option<String> = None;
    {
        let mut consider = |d: &str| {
            if d.is_empty() {
                return;
            }
            data_start = Some(match &data_start {
                Some(s) if s.as_str() <= d => s.clone(),
                _ => d.to_string(),
            });
            data_end = Some(match &data_end {
                Some(s) if s.as_str() >= d => s.clone(),
                _ => d.to_string(),
            });
        };
        for ev in &ds.events {
            consider(&ev.trade_date);
        }
        for t in &ds.trades {
            consider(&t.trade_date);
        }
        for m in &ds.manual {
            consider(&m.trade_date);
        }
        for c in &ds.costs {
            consider(&c.incurred_on);
        }
        for p in &ds.payouts {
            consider(&p.requested_on);
            if let Some(paid_on) = &p.paid_on {
                consider(paid_on);
            }
        }
        for acc in &ds.accounts {
            consider(&acc.opened_on);
        }
    }

    Ok(DashboardResponse {
        summary,
        daily_pnl,
        cash_flows,
        firms: firms_breakdown,
        accounts,
        recent_activity,
        data_range: DataRange {
            start: data_start,
            end: data_end,
        },
    })
}

fn p_note_has(note: &str) -> bool {
    !note.trim().is_empty()
}

/// Validate a date passed to a command.
pub fn require_date(raw: &str, field: &str) -> Result<String, String> {
    validate_date(raw).map_err(|e| format!("{field}：{e}"))
}
