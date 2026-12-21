//! SQLite connection opening and schema migrations.

use rusqlite::Connection;
use std::path::Path;

pub const SCHEMA_VERSION: i64 = 1;

pub fn open_db(path: &str) -> Result<Connection, String> {
    if path != ":memory:" {
        if let Some(parent) = Path::new(path).parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)
                    .map_err(|e| format!("无法创建数据库目录 {}：{e}", parent.display()))?;
            }
        }
    }
    let conn = Connection::open(path).map_err(|e| format!("无法打开数据库 {path}：{e}"))?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;")
        .map_err(|e| format!("数据库初始化失败：{e}"))?;
    if path != ":memory:" {
        let _ = conn.execute_batch("PRAGMA journal_mode = WAL;");
    }
    migrate(&conn)?;
    Ok(conn)
}

pub fn migrate(conn: &Connection) -> Result<(), String> {
    let version: i64 = conn
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .map_err(|e| format!("读取数据库版本失败：{e}"))?;
    if version > SCHEMA_VERSION {
        return Err(format!(
            "数据库版本 ({version}) 高于当前程序支持的版本 ({SCHEMA_VERSION})，请升级应用"
        ));
    }
    if version < 1 {
        conn.execute_batch(
            r#"
            BEGIN;
            CREATE TABLE IF NOT EXISTS firms (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                default_split_bps INTEGER NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_types (
                id TEXT PRIMARY KEY,
                firm_id TEXT NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                split_bps INTEGER,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                firm_id TEXT NOT NULL REFERENCES firms(id) ON DELETE RESTRICT,
                account_type_id TEXT REFERENCES account_types(id) ON DELETE SET NULL,
                name TEXT NOT NULL,
                size_cents INTEGER NOT NULL,
                status TEXT NOT NULL,
                opened_on TEXT NOT NULL,
                closed_on TEXT,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS account_aliases (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                provider TEXT NOT NULL,
                external_id TEXT NOT NULL,
                label TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(provider, external_id)
            );
            CREATE TABLE IF NOT EXISTS account_split_rates (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                effective_from TEXT NOT NULL,
                split_bps INTEGER NOT NULL,
                source TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(account_id, effective_from)
            );
            CREATE TABLE IF NOT EXISTS account_status_history (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                status TEXT NOT NULL,
                changed_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS costs (
                id TEXT PRIMARY KEY,
                account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
                firm_id TEXT REFERENCES firms(id) ON DELETE CASCADE,
                category TEXT NOT NULL,
                amount_cents INTEGER NOT NULL,
                incurred_on TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                CHECK(account_id IS NOT NULL OR firm_id IS NOT NULL)
            );
            CREATE TABLE IF NOT EXISTS payouts (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                requested_on TEXT NOT NULL,
                paid_on TEXT,
                gross_cents INTEGER NOT NULL,
                net_cents INTEGER,
                status TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS manual_pnl_entries (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                trade_date TEXT NOT NULL,
                amount_cents INTEGER NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS import_groups (
                id TEXT PRIMARY KEY,
                imported_at TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'committed',
                rolled_back_at TEXT
            );
            CREATE TABLE IF NOT EXISTS import_batches (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL REFERENCES import_groups(id) ON DELETE CASCADE,
                file_name TEXT NOT NULL,
                file_hash TEXT NOT NULL,
                report_type TEXT NOT NULL,
                account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
                imported_at TEXT NOT NULL,
                period_start TEXT,
                period_end TEXT,
                row_count INTEGER NOT NULL DEFAULT 0,
                new_count INTEGER NOT NULL DEFAULT 0,
                duplicate_count INTEGER NOT NULL DEFAULT 0,
                error_count INTEGER NOT NULL DEFAULT 0,
                status TEXT NOT NULL DEFAULT 'committed',
                rolled_back_at TEXT,
                summary_json TEXT NOT NULL DEFAULT '{}',
                raw_content TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS cash_events (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
                external_id TEXT NOT NULL,
                occurred_at TEXT NOT NULL,
                trade_date TEXT NOT NULL,
                delta_cents INTEGER NOT NULL,
                amount_cents INTEGER NOT NULL,
                kind TEXT NOT NULL,
                raw_type TEXT NOT NULL,
                currency TEXT NOT NULL,
                contract TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                UNIQUE(account_id, external_id)
            );
            CREATE TABLE IF NOT EXISTS trades (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                batch_id TEXT NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
                symbol TEXT NOT NULL,
                qty INTEGER NOT NULL,
                buy_fill_id TEXT NOT NULL,
                sell_fill_id TEXT NOT NULL,
                buy_price TEXT NOT NULL,
                sell_price TEXT NOT NULL,
                pnl_cents INTEGER NOT NULL,
                bought_at TEXT NOT NULL,
                sold_at TEXT NOT NULL,
                exit_at TEXT NOT NULL,
                duration_sec INTEGER NOT NULL,
                trade_date TEXT NOT NULL,
                matched_ledger INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                UNIQUE(account_id, buy_fill_id, sell_fill_id)
            );
            CREATE INDEX IF NOT EXISTS idx_account_types_firm ON account_types(firm_id);
            CREATE INDEX IF NOT EXISTS idx_accounts_firm ON accounts(firm_id);
            CREATE INDEX IF NOT EXISTS idx_aliases_account ON account_aliases(account_id);
            CREATE INDEX IF NOT EXISTS idx_splits_account ON account_split_rates(account_id, effective_from);
            CREATE INDEX IF NOT EXISTS idx_status_history_account ON account_status_history(account_id, changed_at);
            CREATE INDEX IF NOT EXISTS idx_costs_on ON costs(incurred_on);
            CREATE INDEX IF NOT EXISTS idx_payouts_dates ON payouts(status, requested_on, paid_on);
            CREATE INDEX IF NOT EXISTS idx_manual_account_date ON manual_pnl_entries(account_id, trade_date);
            CREATE INDEX IF NOT EXISTS idx_batches_group ON import_batches(group_id);
            CREATE INDEX IF NOT EXISTS idx_batches_hash ON import_batches(file_hash, status);
            CREATE INDEX IF NOT EXISTS idx_cash_account_date ON cash_events(account_id, trade_date);
            CREATE INDEX IF NOT EXISTS idx_cash_batch ON cash_events(batch_id);
            CREATE INDEX IF NOT EXISTS idx_trades_account_date ON trades(account_id, trade_date);
            CREATE INDEX IF NOT EXISTS idx_trades_batch ON trades(batch_id);
            PRAGMA user_version = 1;
            COMMIT;
            "#,
        )
        .map_err(|e| format!("创建数据库结构失败：{e}"))?;
    }
    Ok(())
}
