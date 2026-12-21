//! Single API dispatcher shared by Tauri and the HTTP server, plus CRUD commands.

use crate::db;
use crate::import;
use crate::metrics;
use crate::models::*;
use crate::seed;
use crate::util::{new_id, normalize_optional_date, now_iso, validate_bps, validate_date};
use rusqlite::{params, Connection, OptionalExtension};
use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::{json, Value};

fn parse_args<T: DeserializeOwned>(args: &Value) -> Result<T, String> {
    let value = if args.is_null() { json!({}) } else { args.clone() };
    serde_json::from_value(value).map_err(|e| format!("参数格式错误：{e}"))
}

fn to_value<T: Serialize>(v: T) -> Result<Value, String> {
    serde_json::to_value(v).map_err(|e| format!("响应序列化失败：{e}"))
}

fn arg_str(args: &Value, key: &str) -> Result<String, String> {
    args.get(key)
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .ok_or_else(|| format!("缺少参数 {key}"))
}

fn require_firm(conn: &Connection, firm_id: &str) -> Result<(), String> {
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM firms WHERE id = ?1",
            params![firm_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取机构失败：{e}"))?;
    if exists.is_none() {
        return Err(format!("机构不存在：{firm_id}"));
    }
    Ok(())
}

fn require_account(conn: &Connection, account_id: &str) -> Result<String, String> {
    let firm_id: Option<String> = conn
        .query_row(
            "SELECT firm_id FROM accounts WHERE id = ?1",
            params![account_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取账号失败：{e}"))?;
    firm_id.ok_or_else(|| format!("账号不存在：{account_id}"))
}

/* ----------------------------- firms & account types ----------------------------- */

fn save_firm(conn: &mut Connection, input: SaveFirmInput) -> Result<Firm, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("机构名称不能为空".to_string());
    }
    validate_bps(input.default_split_bps)?;
    let notes = input.notes.unwrap_or_default();
    let existing_id = input.id.filter(|s| !s.trim().is_empty());
    if let Some(id) = existing_id {
        let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
        let created_at: Option<String> = tx
            .query_row(
                "SELECT created_at FROM firms WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| format!("读取机构失败：{e}"))?;
        let Some(created_at) = created_at else {
            return Err(format!("机构不存在：{id}"));
        };
        tx.execute(
            "UPDATE firms SET name = ?1, default_split_bps = ?2, notes = ?3 WHERE id = ?4",
            params![name, input.default_split_bps, notes, id],
        )
        .map_err(|e| format!("保存机构失败：{e}"))?;
        tx.commit().map_err(|e| format!("保存机构失败：{e}"))?;
        Ok(Firm {
            id,
            name,
            default_split_bps: input.default_split_bps,
            notes,
            created_at,
        })
    } else {
        let id = new_id("firm");
        let created_at = now_iso();
        conn.execute(
            "INSERT INTO firms (id, name, default_split_bps, notes, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, name, input.default_split_bps, notes, created_at],
        )
        .map_err(|e| format!("保存机构失败：{e}"))?;
        Ok(Firm {
            id,
            name,
            default_split_bps: input.default_split_bps,
            notes,
            created_at,
        })
    }
}

fn delete_firm(conn: &mut Connection, id: &str) -> Result<Value, String> {
    require_firm(conn, id)?;
    let account_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM accounts WHERE firm_id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| format!("读取账号失败：{e}"))?;
    if account_count > 0 {
        return Err("该机构下仍有账号，请先删除或转移账号".to_string());
    }
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute("DELETE FROM firms WHERE id = ?1", params![id])
        .map_err(|e| format!("删除机构失败：{e}"))?;
    tx.commit().map_err(|e| format!("删除机构失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

fn save_account_type(conn: &mut Connection, input: SaveAccountTypeInput) -> Result<AccountType, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("账号类型名称不能为空".to_string());
    }
    require_firm(conn, &input.firm_id)?;
    if let Some(bps) = input.split_bps {
        validate_bps(bps)?;
    }
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let existing_id = input.id.filter(|s| !s.trim().is_empty());
    if let Some(id) = existing_id {
        let existing: Option<(String, i64)> = tx
            .query_row(
                "SELECT created_at, sort_order FROM account_types WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| format!("读取账号类型失败：{e}"))?;
        let Some((created_at, old_sort)) = existing else {
            return Err(format!("账号类型不存在：{id}"));
        };
        let sort_order = input.sort_order.unwrap_or(old_sort);
        tx.execute(
            "UPDATE account_types SET firm_id = ?1, name = ?2, split_bps = ?3, sort_order = ?4 WHERE id = ?5",
            params![input.firm_id, name, input.split_bps, sort_order, id],
        )
        .map_err(|e| format!("保存账号类型失败：{e}"))?;
        tx.commit().map_err(|e| format!("保存账号类型失败：{e}"))?;
        Ok(AccountType {
            id,
            firm_id: input.firm_id,
            name,
            split_bps: input.split_bps,
            sort_order,
            created_at,
        })
    } else {
        let id = new_id("atype");
        let created_at = now_iso();
        let sort_order = match input.sort_order {
            Some(s) => s,
            None => {
                let next: i64 = tx
                    .query_row(
                        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM account_types WHERE firm_id = ?1",
                        params![input.firm_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                next
            }
        };
        tx.execute(
            "INSERT INTO account_types (id, firm_id, name, split_bps, sort_order, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, input.firm_id, name, input.split_bps, sort_order, created_at],
        )
        .map_err(|e| format!("保存账号类型失败：{e}"))?;
        tx.commit().map_err(|e| format!("保存账号类型失败：{e}"))?;
        Ok(AccountType {
            id,
            firm_id: input.firm_id,
            name,
            split_bps: input.split_bps,
            sort_order,
            created_at,
        })
    }
}

fn delete_account_type(conn: &mut Connection, id: &str) -> Result<Value, String> {
    let exists: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM account_types WHERE id = ?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取账号类型失败：{e}"))?;
    if exists.is_none() {
        return Err(format!("账号类型不存在：{id}"));
    }
    let used: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM accounts WHERE account_type_id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(|e| format!("读取账号失败：{e}"))?;
    if used > 0 {
        return Err("该账号类型仍被账号使用，无法删除".to_string());
    }
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute("DELETE FROM account_types WHERE id = ?1", params![id])
        .map_err(|e| format!("删除账号类型失败：{e}"))?;
    tx.commit().map_err(|e| format!("删除账号类型失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

/* ----------------------------- accounts ----------------------------- */

fn validate_account_type_for_firm(conn: &Connection, type_id: &str, firm_id: &str) -> Result<(), String> {
    let firm: Option<Option<String>> = conn
        .query_row(
            "SELECT firm_id FROM account_types WHERE id = ?1",
            params![type_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取账号类型失败：{e}"))?;
    match firm {
        Some(Some(f)) if f == firm_id => Ok(()),
        Some(_) => Err("账号类型不属于所选机构".to_string()),
        None => Err(format!("账号类型不存在：{type_id}")),
    }
}

fn create_account(conn: &mut Connection, input: CreateAccountInput) -> Result<AccountSummary, String> {
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("账号名称不能为空".to_string());
    }
    require_firm(conn, &input.firm_id)?;
    if input.size_cents <= 0 {
        return Err("账号规模必须大于 0".to_string());
    }
    if let Some(tid) = input.account_type_id.as_deref().filter(|s| !s.trim().is_empty()) {
        validate_account_type_for_firm(conn, tid, &input.firm_id)?;
    }
    let opened_on = validate_date(&input.opened_on).map_err(|e| format!("开户日期：{e}"))?;
    let closed_on = normalize_optional_date(input.closed_on.clone(), "关闭日期")?;
    if let Some(c) = &closed_on {
        if c < &opened_on {
            return Err("关闭日期不能早于开户日期".to_string());
        }
    }
    if let Some(bps) = input.initial_split_bps {
        validate_bps(bps)?;
    }
    if let Some(cost) = &input.initial_cost {
        if cost.amount_cents <= 0 {
            return Err("初始成本金额必须大于 0".to_string());
        }
        validate_date(&cost.incurred_on).map_err(|e| format!("成本发生日期：{e}"))?;
    }
    let account_type_id = input
        .account_type_id
        .filter(|s| !s.trim().is_empty());
    let notes = input.notes.unwrap_or_default();
    let now = now_iso();
    let id = new_id("acct");
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute(
        "INSERT INTO accounts (id, firm_id, account_type_id, name, size_cents, status, opened_on, closed_on, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            input.firm_id,
            account_type_id,
            name,
            input.size_cents,
            input.status.as_str(),
            opened_on,
            closed_on,
            notes,
            now
        ],
    )
    .map_err(|e| format!("创建账号失败：{e}"))?;
    let (split_bps, split_source) = if let Some(bps) = input.initial_split_bps {
        (bps, SplitSource::AccountOverride)
    } else if let Some(tid) = &account_type_id {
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
                    params![input.firm_id],
                    |r| r.get(0),
                )
                .map_err(|e| format!("读取机构分成比例失败：{e}"))?;
            (firm_split, SplitSource::FirmDefault)
        }
    } else {
        let firm_split: i64 = tx
            .query_row(
                "SELECT default_split_bps FROM firms WHERE id = ?1",
                params![input.firm_id],
                |r| r.get(0),
            )
            .map_err(|e| format!("读取机构分成比例失败：{e}"))?;
        (firm_split, SplitSource::FirmDefault)
    };
    tx.execute(
        "INSERT INTO account_split_rates (id, account_id, effective_from, split_bps, source, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            new_id("split"),
            id,
            opened_on,
            split_bps,
            split_source.as_str(),
            now
        ],
    )
    .map_err(|e| format!("创建分成记录失败：{e}"))?;
    tx.execute(
        "INSERT INTO account_status_history (id, account_id, status, changed_at) VALUES (?1, ?2, ?3, ?4)",
        params![new_id("shist"), id, input.status.as_str(), now],
    )
    .map_err(|e| format!("记录账号状态失败：{e}"))?;
    if let Some(cost) = &input.initial_cost {
        let category = cost.category.unwrap_or(CostCategory::Purchase);
        let incurred_on = validate_date(&cost.incurred_on).map_err(|e| format!("成本发生日期：{e}"))?;
        tx.execute(
            "INSERT INTO costs (id, account_id, firm_id, category, amount_cents, incurred_on, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                new_id("cost"),
                id,
                input.firm_id,
                category.as_str(),
                cost.amount_cents,
                incurred_on,
                cost.note.clone().unwrap_or_default(),
                now
            ],
        )
        .map_err(|e| format!("创建初始成本失败：{e}"))?;
    }
    tx.commit().map_err(|e| format!("创建账号失败：{e}"))?;
    metrics::account_summary(conn, &id)
}

fn update_account(conn: &mut Connection, input: UpdateAccountInput) -> Result<AccountSummary, String> {
    require_account(conn, &input.id)?;
    let name = input.name.trim().to_string();
    if name.is_empty() {
        return Err("账号名称不能为空".to_string());
    }
    require_firm(conn, &input.firm_id)?;
    if input.size_cents <= 0 {
        return Err("账号规模必须大于 0".to_string());
    }
    let account_type_id = input.account_type_id.filter(|s| !s.trim().is_empty());
    if let Some(tid) = account_type_id.as_deref() {
        validate_account_type_for_firm(conn, tid, &input.firm_id)?;
    }
    let opened_on = validate_date(&input.opened_on).map_err(|e| format!("开户日期：{e}"))?;
    let closed_on = normalize_optional_date(input.closed_on.clone(), "关闭日期")?;
    if let Some(c) = &closed_on {
        if c < &opened_on {
            return Err("关闭日期不能早于开户日期".to_string());
        }
    }
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let changed = tx
        .execute(
            "UPDATE accounts SET firm_id = ?1, account_type_id = ?2, name = ?3, size_cents = ?4,
                    opened_on = ?5, closed_on = ?6, notes = ?7 WHERE id = ?8",
            params![
                input.firm_id,
                account_type_id,
                name,
                input.size_cents,
                opened_on,
                closed_on,
                input.notes.unwrap_or_default(),
                input.id
            ],
        )
        .map_err(|e| format!("更新账号失败：{e}"))?;
    if changed == 0 {
        return Err(format!("账号不存在：{}", input.id));
    }
    tx.commit().map_err(|e| format!("更新账号失败：{e}"))?;
    metrics::account_summary(conn, &input.id)
}

fn set_account_status(conn: &mut Connection, input: SetAccountStatusInput) -> Result<AccountSummary, String> {
    require_account(conn, &input.account_id)?;
    let current: Option<String> = conn
        .query_row(
            "SELECT status FROM accounts WHERE id = ?1",
            params![input.account_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| format!("读取账号失败：{e}"))?;
    if current.as_deref() == Some(input.status.as_str()) {
        return metrics::account_summary(conn, &input.account_id);
    }
    let now = now_iso();
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute(
        "UPDATE accounts SET status = ?1 WHERE id = ?2",
        params![input.status.as_str(), input.account_id],
    )
    .map_err(|e| format!("更新账号状态失败：{e}"))?;
    tx.execute(
        "INSERT INTO account_status_history (id, account_id, status, changed_at) VALUES (?1, ?2, ?3, ?4)",
        params![new_id("shist"), input.account_id, input.status.as_str(), now],
    )
    .map_err(|e| format!("记录账号状态失败：{e}"))?;
    tx.commit().map_err(|e| format!("更新账号状态失败：{e}"))?;
    metrics::account_summary(conn, &input.account_id)
}

fn set_account_split(conn: &mut Connection, input: SetAccountSplitInput) -> Result<AccountSummary, String> {
    require_account(conn, &input.account_id)?;
    let effective_from = validate_date(&input.effective_from).map_err(|e| format!("生效日期：{e}"))?;
    validate_bps(input.split_bps)?;
    let now = now_iso();
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute(
        "DELETE FROM account_split_rates WHERE account_id = ?1 AND effective_from = ?2",
        params![input.account_id, effective_from],
    )
    .map_err(|e| format!("保存分成失败：{e}"))?;
    tx.execute(
        "INSERT INTO account_split_rates (id, account_id, effective_from, split_bps, source, created_at)
         VALUES (?1, ?2, ?3, ?4, 'account_override', ?5)",
        params![new_id("split"), input.account_id, effective_from, input.split_bps, now],
    )
    .map_err(|e| format!("保存分成失败：{e}"))?;
    tx.commit().map_err(|e| format!("保存分成失败：{e}"))?;
    metrics::account_summary(conn, &input.account_id)
}

fn sync_split_defaults(conn: &mut Connection, input: SyncSplitDefaultsInput) -> Result<Value, String> {
    require_firm(conn, &input.firm_id)?;
    let effective_from = validate_date(&input.effective_from).map_err(|e| format!("生效日期：{e}"))?;
    let now = now_iso();
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let firm_default: i64 = tx
        .query_row(
            "SELECT default_split_bps FROM firms WHERE id = ?1",
            params![input.firm_id],
            |r| r.get(0),
        )
        .map_err(|e| format!("读取机构失败：{e}"))?;
    // (account_id, account_type_id)
    let accounts: Vec<(String, Option<String>)> = {
        let mut stmt = tx
            .prepare("SELECT id, account_type_id FROM accounts WHERE firm_id = ?1 ORDER BY created_at ASC, id ASC")
            .map_err(|e| format!("读取账号失败：{e}"))?;
        let rows = stmt
            .query_map(params![input.firm_id], |r| Ok((r.get(0)?, r.get(1)?)))
            .map_err(|e| format!("读取账号失败：{e}"))?;
        let mut v = Vec::new();
        for row in rows {
            v.push(row.map_err(|e| format!("读取账号失败：{e}"))?);
        }
        v
    };
    let mut updated = 0i64;
    for (account_id, type_id) in accounts {
        let latest: Option<(String, i64, String)> = tx
            .query_row(
                "SELECT id, split_bps, source FROM account_split_rates WHERE account_id = ?1
                 ORDER BY effective_from DESC, id DESC LIMIT 1",
                params![account_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()
            .map_err(|e| format!("读取分成记录失败：{e}"))?;
        if let Some((_id, _bps, source)) = &latest {
            if source == SplitSource::AccountOverride.as_str() {
                continue;
            }
        }
        let mut target = (firm_default, SplitSource::FirmDefault);
        if let Some(tid) = &type_id {
            let type_split: Option<Option<i64>> = tx
                .query_row(
                    "SELECT split_bps FROM account_types WHERE id = ?1",
                    params![tid],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| format!("读取账号类型失败：{e}"))?;
            if let Some(Some(bps)) = type_split {
                target = (bps, SplitSource::AccountType);
            }
        }
        let needs_update = match &latest {
            Some((_, bps, _)) => *bps != target.0,
            None => true,
        };
        if !needs_update {
            continue;
        }
        tx.execute(
            "DELETE FROM account_split_rates WHERE account_id = ?1 AND effective_from = ?2",
            params![account_id, effective_from],
        )
        .map_err(|e| format!("同步分成失败：{e}"))?;
        tx.execute(
            "INSERT INTO account_split_rates (id, account_id, effective_from, split_bps, source, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                new_id("split"),
                account_id,
                effective_from,
                target.0,
                target.1.as_str(),
                now
            ],
        )
        .map_err(|e| format!("同步分成失败：{e}"))?;
        updated += 1;
    }
    tx.commit().map_err(|e| format!("同步分成失败：{e}"))?;
    Ok(json!({ "updated": updated }))
}

fn delete_account(conn: &mut Connection, account_id: &str) -> Result<Value, String> {
    require_account(conn, account_id)?;
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    tx.execute("DELETE FROM accounts WHERE id = ?1", params![account_id])
        .map_err(|e| format!("删除账号失败：{e}"))?;
    tx.commit().map_err(|e| format!("删除账号失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

/* ----------------------------- costs / payouts / manual P&L ----------------------------- */

fn save_cost(conn: &mut Connection, input: SaveCostInput) -> Result<CostEntry, String> {
    let account_id = input.account_id.filter(|s| !s.trim().is_empty());
    let mut firm_id = input.firm_id.filter(|s| !s.trim().is_empty());
    if let Some(aid) = account_id.as_deref() {
        let account_firm = require_account(conn, aid)?;
        if let Some(fid) = &firm_id {
            if fid != &account_firm {
                return Err("机构与账号不匹配".to_string());
            }
        } else {
            firm_id = Some(account_firm);
        }
    } else if let Some(fid) = firm_id.as_deref() {
        require_firm(conn, fid)?;
    } else {
        return Err("成本必须关联账号或机构".to_string());
    }
    if input.amount_cents <= 0 {
        return Err("成本金额必须大于 0".to_string());
    }
    let incurred_on = validate_date(&input.incurred_on).map_err(|e| format!("成本日期：{e}"))?;
    let note = input.note.unwrap_or_default();
    let existing_id = input.id.filter(|s| !s.trim().is_empty());
    let id = if let Some(id) = existing_id {
        let changed = conn
            .execute(
                "UPDATE costs SET account_id = ?1, firm_id = ?2, category = ?3, amount_cents = ?4,
                        incurred_on = ?5, note = ?6 WHERE id = ?7",
                params![
                    account_id,
                    firm_id,
                    input.category.as_str(),
                    input.amount_cents,
                    incurred_on,
                    note,
                    id
                ],
            )
            .map_err(|e| format!("保存成本失败：{e}"))?;
        if changed == 0 {
            return Err(format!("成本记录不存在：{id}"));
        }
        id
    } else {
        let id = new_id("cost");
        conn.execute(
            "INSERT INTO costs (id, account_id, firm_id, category, amount_cents, incurred_on, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                id,
                account_id,
                firm_id,
                input.category.as_str(),
                input.amount_cents,
                incurred_on,
                note,
                now_iso()
            ],
        )
        .map_err(|e| format!("保存成本失败：{e}"))?;
        id
    };
    let ledger = metrics::list_cash_ledger(conn)?;
    ledger
        .costs
        .into_iter()
        .find(|c| c.id == id)
        .ok_or_else(|| "成本记录保存后读取失败".to_string())
}

fn delete_cost(conn: &mut Connection, id: &str) -> Result<Value, String> {
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let changed = tx
        .execute("DELETE FROM costs WHERE id = ?1", params![id])
        .map_err(|e| format!("删除成本失败：{e}"))?;
    if changed == 0 {
        return Err(format!("成本记录不存在：{id}"));
    }
    tx.commit().map_err(|e| format!("删除成本失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

fn save_payout(conn: &mut Connection, input: SavePayoutInput) -> Result<PayoutEntry, String> {
    require_account(conn, &input.account_id)?;
    let requested_on = validate_date(&input.requested_on).map_err(|e| format!("申请日期：{e}"))?;
    let paid_on = normalize_optional_date(input.paid_on.clone(), "到账日期")?;
    if input.gross_cents <= 0 {
        return Err("出金总额必须大于 0".to_string());
    }
    if let Some(net) = input.net_cents {
        if net < 0 {
            return Err("实际到账金额不能为负数".to_string());
        }
    }
    if input.status == PayoutStatus::Paid {
        if paid_on.is_none() {
            return Err("状态为已到账的出金必须填写到账日期".to_string());
        }
        if input.net_cents.is_none() {
            return Err("状态为已到账的出金必须填写实际到账金额".to_string());
        }
    }
    let note = input.note.unwrap_or_default();
    let existing_id = input.id.filter(|s| !s.trim().is_empty());
    let id = if let Some(id) = existing_id {
        let changed = conn
            .execute(
                "UPDATE payouts SET account_id = ?1, requested_on = ?2, paid_on = ?3, gross_cents = ?4,
                        net_cents = ?5, status = ?6, note = ?7 WHERE id = ?8",
                params![
                    input.account_id,
                    requested_on,
                    paid_on,
                    input.gross_cents,
                    input.net_cents,
                    input.status.as_str(),
                    note,
                    id
                ],
            )
            .map_err(|e| format!("保存出金失败：{e}"))?;
        if changed == 0 {
            return Err(format!("出金记录不存在：{id}"));
        }
        id
    } else {
        let id = new_id("payout");
        conn.execute(
            "INSERT INTO payouts (id, account_id, requested_on, paid_on, gross_cents, net_cents, status, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                id,
                input.account_id,
                requested_on,
                paid_on,
                input.gross_cents,
                input.net_cents,
                input.status.as_str(),
                note,
                now_iso()
            ],
        )
        .map_err(|e| format!("保存出金失败：{e}"))?;
        id
    };
    let ledger = metrics::list_cash_ledger(conn)?;
    ledger
        .payouts
        .into_iter()
        .find(|p| p.id == id)
        .ok_or_else(|| "出金记录保存后读取失败".to_string())
}

fn delete_payout(conn: &mut Connection, id: &str) -> Result<Value, String> {
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let changed = tx
        .execute("DELETE FROM payouts WHERE id = ?1", params![id])
        .map_err(|e| format!("删除出金失败：{e}"))?;
    if changed == 0 {
        return Err(format!("出金记录不存在：{id}"));
    }
    tx.commit().map_err(|e| format!("删除出金失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

fn save_manual_pnl(conn: &mut Connection, input: SaveManualPnlInput) -> Result<ManualPnlEntry, String> {
    require_account(conn, &input.account_id)?;
    let trade_date = validate_date(&input.trade_date).map_err(|e| format!("交易日期：{e}"))?;
    let note = input.note.unwrap_or_default();
    let existing_id = input.id.filter(|s| !s.trim().is_empty());
    let id = if let Some(id) = existing_id {
        let changed = conn
            .execute(
                "UPDATE manual_pnl_entries SET account_id = ?1, trade_date = ?2, amount_cents = ?3, note = ?4 WHERE id = ?5",
                params![input.account_id, trade_date, input.amount_cents, note, id],
            )
            .map_err(|e| format!("保存手工盈亏失败：{e}"))?;
        if changed == 0 {
            return Err(format!("手工盈亏记录不存在：{id}"));
        }
        id
    } else {
        let id = new_id("mpnl");
        conn.execute(
            "INSERT INTO manual_pnl_entries (id, account_id, trade_date, amount_cents, note, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                id,
                input.account_id,
                trade_date,
                input.amount_cents,
                note,
                now_iso()
            ],
        )
        .map_err(|e| format!("保存手工盈亏失败：{e}"))?;
        id
    };
    let entries = metrics::list_manual_pnl(conn, None)?;
    entries
        .into_iter()
        .find(|e| e.id == id)
        .ok_or_else(|| "手工盈亏保存后读取失败".to_string())
}

fn delete_manual_pnl(conn: &mut Connection, id: &str) -> Result<Value, String> {
    let tx = conn.transaction().map_err(|e| format!("开启事务失败：{e}"))?;
    let changed = tx
        .execute("DELETE FROM manual_pnl_entries WHERE id = ?1", params![id])
        .map_err(|e| format!("删除手工盈亏失败：{e}"))?;
    if changed == 0 {
        return Err(format!("手工盈亏记录不存在：{id}"));
    }
    tx.commit().map_err(|e| format!("删除手工盈亏失败：{e}"))?;
    Ok(json!({ "ok": true }))
}

/* ----------------------------- dispatcher ----------------------------- */

/// Single dispatcher used by Tauri's `api_dispatch` and the HTTP server.
pub fn dispatch(db: &mut Connection, command: &str, args_json: &Value) -> Result<Value, String> {
    let args = if args_json.is_null() {
        json!({})
    } else {
        args_json.clone()
    };
    match command {
        "get_bootstrap" => to_value(metrics::get_bootstrap(db)?),
        "seed_demo" => to_value(seed::seed_demo(db)?),
        "get_dashboard" => {
            let req: DashboardRequest = parse_args(&args)?;
            to_value(metrics::get_dashboard(db, &req)?)
        }
        "list_accounts" => to_value(metrics::list_accounts(db)?),
        "get_account_detail" => {
            let account_id = arg_str(&args, "accountId")?;
            to_value(metrics::get_account_detail(db, &account_id)?)
        }
        "save_firm" => {
            let input: SaveFirmInput = parse_args(&args)?;
            to_value(save_firm(db, input)?)
        }
        "delete_firm" => {
            let id = arg_str(&args, "id")?;
            delete_firm(db, &id)
        }
        "save_account_type" => {
            let input: SaveAccountTypeInput = parse_args(&args)?;
            to_value(save_account_type(db, input)?)
        }
        "delete_account_type" => {
            let id = arg_str(&args, "id")?;
            delete_account_type(db, &id)
        }
        "create_account" => {
            let input: CreateAccountInput = parse_args(&args)?;
            to_value(create_account(db, input)?)
        }
        "update_account" => {
            let input: UpdateAccountInput = parse_args(&args)?;
            to_value(update_account(db, input)?)
        }
        "set_account_status" => {
            let input: SetAccountStatusInput = parse_args(&args)?;
            to_value(set_account_status(db, input)?)
        }
        "set_account_split" => {
            let input: SetAccountSplitInput = parse_args(&args)?;
            to_value(set_account_split(db, input)?)
        }
        "sync_split_defaults" => {
            let input: SyncSplitDefaultsInput = parse_args(&args)?;
            sync_split_defaults(db, input)
        }
        "delete_account" => {
            let account_id = arg_str(&args, "accountId")?;
            delete_account(db, &account_id)
        }
        "list_cash_ledger" => to_value(metrics::list_cash_ledger(db)?),
        "save_cost" => {
            let input: SaveCostInput = parse_args(&args)?;
            to_value(save_cost(db, input)?)
        }
        "delete_cost" => {
            let id = arg_str(&args, "id")?;
            delete_cost(db, &id)
        }
        "save_payout" => {
            let input: SavePayoutInput = parse_args(&args)?;
            to_value(save_payout(db, input)?)
        }
        "delete_payout" => {
            let id = arg_str(&args, "id")?;
            delete_payout(db, &id)
        }
        "list_manual_pnl" => {
            let input: ListManualPnlInput = parse_args(&args)?;
            to_value(metrics::list_manual_pnl(db, input.account_id.as_deref())?)
        }
        "save_manual_pnl" => {
            let input: SaveManualPnlInput = parse_args(&args)?;
            to_value(save_manual_pnl(db, input)?)
        }
        "delete_manual_pnl" => {
            let id = arg_str(&args, "id")?;
            delete_manual_pnl(db, &id)
        }
        "preview_import" => {
            let req: ImportRequest = parse_args(&args)?;
            to_value(import::preview_import(db, &req)?)
        }
        "commit_import" => {
            let req: ImportRequest = parse_args(&args)?;
            to_value(import::commit_import(db, &req)?)
        }
        "list_imports" => to_value(import::list_imports(db)?),
        "rollback_import" => {
            let group_id = arg_str(&args, "groupId")?;
            to_value(import::rollback_import(db, &group_id)?)
        }
        other => Err(format!("未知命令：{other}")),
    }
}

/// Expose schema init helper for callers that only have a path.
pub fn open_and_init(path: &str) -> Result<Connection, String> {
    db::open_db(path)
}
