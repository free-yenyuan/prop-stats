//! Demo seed builder using embedded Tradovate sample CSVs.

use crate::import::commit_import;
use crate::models::*;
use crate::util::new_id;
use rusqlite::{params, Connection};
use std::collections::HashMap;

pub const SAMPLE_PERFORMANCE_CSV: &str = include_str!("../../../samples/Performance.csv");
pub const SAMPLE_CASH_HISTORY_CSV: &str = include_str!("../../../samples/Cash History.csv");

pub const SAMPLE_EXTERNAL_ACCOUNT: &str = "PAAPEX2514430000043";
pub const SAMPLE_FIRM_NAME: &str = "Apex Trader Funding";
pub const SAMPLE_ACCOUNT_TYPE_NAME: &str = "Funded 50K";
pub const SAMPLE_ACCOUNT_NAME: &str = "Apex 50K";

pub fn seed_demo(conn: &mut Connection) -> Result<SeedDemoResponse, String> {
    let firm_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM firms", [], |r| r.get(0))
        .map_err(|e| format!("读取机构失败：{e}"))?;
    if firm_count > 0 {
        return Ok(SeedDemoResponse {
            seeded: false,
            group_id: None,
            message: Some("数据库中已有机构数据，未重复载入示例数据".to_string()),
        });
    }
    let now = crate::util::now_iso();
    let firm_id = new_id("firm");
    let type_id = new_id("atype");
    conn.execute(
        "INSERT INTO firms (id, name, default_split_bps, notes, created_at) VALUES (?1, ?2, 9000, '', ?3)",
        params![firm_id, SAMPLE_FIRM_NAME, now],
    )
    .map_err(|e| format!("创建示例机构失败：{e}"))?;
    conn.execute(
        "INSERT INTO account_types (id, firm_id, name, split_bps, sort_order, created_at)
         VALUES (?1, ?2, ?3, 9000, 0, ?4)",
        params![type_id, firm_id, SAMPLE_ACCOUNT_TYPE_NAME, now],
    )
    .map_err(|e| format!("创建示例账号类型失败：{e}"))?;

    let mut resolutions = HashMap::new();
    resolutions.insert(
        SAMPLE_EXTERNAL_ACCOUNT.to_string(),
        ExternalAccountResolution::Create {
            firm_id: firm_id.clone(),
            name: SAMPLE_ACCOUNT_NAME.to_string(),
            account_type_id: Some(type_id.clone()),
            size_cents: 5_000_000,
            initial_split_bps: None,
            opened_on: Some("2026-12-01".to_string()),
            status: Some(AccountStatus::Funded),
        },
    );
    let req = ImportRequest {
        files: vec![
            ImportFileInput {
                file_name: "Performance.csv".to_string(),
                content: SAMPLE_PERFORMANCE_CSV.to_string(),
            },
            ImportFileInput {
                file_name: "Cash History.csv".to_string(),
                content: SAMPLE_CASH_HISTORY_CSV.to_string(),
            },
        ],
        resolutions,
        performance_assignments: HashMap::new(),
        type_mappings: HashMap::new(),
    };
    match commit_import(conn, &req) {
        Ok(resp) => Ok(SeedDemoResponse {
            seeded: true,
            group_id: Some(resp.group_id),
            message: None,
        }),
        Err(e) => {
            // Clean up the firm (cascades account type) if the seed import failed.
            let _ = conn.execute("DELETE FROM firms WHERE id = ?1", params![firm_id]);
            Err(format!("载入示例数据失败：{e}"))
        }
    }
}
