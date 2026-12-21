use propstats_core::csv::{
    parse_csv, parse_duration_sec, parse_money_cents, parse_tradovate_timestamp,
};
use propstats_core::db::open_db;
use propstats_core::dispatch;
use propstats_core::rusqlite::Connection;
use propstats_core::util::apply_split;
use serde_json::{json, Value};

fn fresh() -> Connection {
    open_db(":memory:").expect("open memory db")
}

fn call(conn: &mut Connection, command: &str, args: Value) -> Value {
    dispatch(conn, command, &args).unwrap_or_else(|e| panic!("{command} failed: {e}"))
}

fn call_err(conn: &mut Connection, command: &str, args: Value) -> String {
    dispatch(conn, command, &args).expect_err(&format!("{command} should fail"))
}

fn setup_firm(conn: &mut Connection, default_bps: i64) -> String {
    let firm = call(
        conn,
        "save_firm",
        json!({"name": "Test Firm", "defaultSplitBps": default_bps, "notes": ""}),
    );
    firm["id"].as_str().unwrap().to_string()
}

fn setup_type(conn: &mut Connection, firm_id: &str, name: &str, split_bps: Option<i64>) -> String {
    let t = call(
        conn,
        "save_account_type",
        json!({"firmId": firm_id, "name": name, "splitBps": split_bps}),
    );
    t["id"].as_str().unwrap().to_string()
}

fn setup_account(
    conn: &mut Connection,
    firm_id: &str,
    type_id: Option<&str>,
    name: &str,
    opened_on: &str,
    initial_split: Option<i64>,
) -> String {
    let mut input = json!({
        "firmId": firm_id,
        "accountTypeId": type_id,
        "name": name,
        "sizeCents": 5_000_000,
        "status": "funded",
        "openedOn": opened_on,
    });
    if let Some(bps) = initial_split {
        input["initialSplitBps"] = json!(bps);
    }
    let acct = call(conn, "create_account", input);
    acct["id"].as_str().unwrap().to_string()
}

fn sample_perf() -> &'static str {
    propstats_core::seed::SAMPLE_PERFORMANCE_CSV
}

fn sample_cash() -> &'static str {
    propstats_core::seed::SAMPLE_CASH_HISTORY_CSV
}

#[test]
fn sample_seed_totals_and_import_invariants() {
    let mut conn = fresh();
    let seeded = call(&mut conn, "seed_demo", json!({}));
    assert_eq!(seeded["seeded"], true);
    let group_id = seeded["groupId"].as_str().unwrap().to_string();
    assert!(!group_id.is_empty());

    let seeded_again = call(&mut conn, "seed_demo", json!({}));
    assert_eq!(seeded_again["seeded"], false);
    assert!(seeded_again["message"].as_str().unwrap().contains("已有"));

    let boot = call(&mut conn, "get_bootstrap", json!({}));
    assert_eq!(boot["firms"].as_array().unwrap().len(), 1);
    assert_eq!(boot["firms"][0]["name"], "Apex Trader Funding");
    assert_eq!(boot["firms"][0]["defaultSplitBps"], 9000);
    assert_eq!(boot["accountTypes"].as_array().unwrap().len(), 1);
    assert_eq!(boot["accountTypes"][0]["name"], "Funded 50K");
    assert_eq!(boot["accountTypes"][0]["splitBps"], 9000);
    assert_eq!(boot["accounts"].as_array().unwrap().len(), 1);
    let acct = &boot["accounts"][0];
    assert_eq!(acct["name"], "Apex 50K");
    assert_eq!(acct["sizeCents"], 5_000_000);
    assert_eq!(acct["status"], "funded");
    assert_eq!(acct["openedOn"], "2026-12-01");
    assert_eq!(acct["currentSplitBps"], 9000);
    assert_eq!(acct["currentSplitSource"], "account_type");
    assert_eq!(acct["aliases"].as_array().unwrap().len(), 1);
    assert_eq!(acct["aliases"][0]["externalId"], "PAAPEX2514430000043");
    assert_eq!(boot["counts"]["accounts"], 1);
    assert_eq!(boot["counts"]["activeAccounts"], 1);
    assert_eq!(boot["counts"]["importGroups"], 1);
    let account_id = acct["id"].as_str().unwrap().to_string();

    let dash = call(&mut conn, "get_dashboard", json!({}));
    let s = &dash["summary"];
    assert_eq!(s["grossTradePnlCents"], 258350);
    assert_eq!(s["commissionCents"], -20770);
    assert_eq!(s["adjustmentCents"], -51055);
    assert_eq!(s["otherCents"], 0);
    assert_eq!(s["manualPnlCents"], 0);
    assert_eq!(s["preSplitPnlCents"], 186525);
    assert_eq!(s["afterSplitPnlCents"], 167872);
    assert_eq!(s["tradingDays"], 11);
    assert_eq!(s["profitableDays"], 7);
    assert_eq!(s["lossDays"], 4);
    assert_eq!(s["hasEstimatedDays"], false);
    assert_eq!(s["totalCostsCents"], 0);
    assert_eq!(s["cashNetCents"], 0);

    let daily = dash["dailyPnl"].as_array().unwrap();
    assert_eq!(daily.len(), 11);
    let mut prev = "";
    for row in daily {
        let d = row["date"].as_str().unwrap();
        assert!(d > prev, "daily rows sorted asc");
        prev = d;
        assert_ne!(d, "2026-12-01", "funding-only day must not be a P&L day");
        assert!(row["effectiveSplitBps"].is_null());
        assert!(row.get("accountId").is_none());
        assert_eq!(row["isEstimated"], false);
    }
    let d1202 = daily.iter().find(|r| r["date"] == "2026-12-02").unwrap();
    assert_eq!(d1202["preSplitCents"], 53302);
    assert_eq!(d1202["afterSplitCents"], 47972);
    assert_eq!(d1202["sources"], json!(["ledger"]));
    let after_sum: i64 = daily
        .iter()
        .map(|r| r["afterSplitCents"].as_i64().unwrap())
        .sum();
    assert_eq!(after_sum, 167872);

    // DB invariants directly.
    let events_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM cash_events", [], |r| r.get(0))
        .unwrap();
    assert_eq!(events_count, 418);
    let trade_pnl_events: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM cash_events WHERE kind = 'trade_pnl'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(trade_pnl_events, 145);
    let trades_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM trades", [], |r| r.get(0))
        .unwrap();
    assert_eq!(trades_count, 146);
    let trades_pnl_sum: i64 = conn
        .query_row("SELECT SUM(pnl_cents) FROM trades", [], |r| r.get(0))
        .unwrap();
    assert_eq!(trades_pnl_sum, 258350);
    let matched_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM trades WHERE matched_ledger = 1",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(matched_count, 145);
    let zero_row: (i64, String, i64) = conn
        .query_row(
            "SELECT pnl_cents, trade_date, matched_ledger FROM trades
             WHERE buy_fill_id = '752170361105' AND sell_fill_id = '752170361123'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .unwrap();
    assert_eq!(zero_row.0, 0);
    assert_eq!(zero_row.1, "2026-12-04");
    assert_eq!(zero_row.2, 0);

    // After-midnight rows belong to the Cash History Date column.
    let ev_date: (String, String) = conn
        .query_row(
            "SELECT occurred_at, trade_date FROM cash_events WHERE external_id = '752170360128'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(ev_date.0, "2026-12-03T00:35:37");
    assert_eq!(ev_date.1, "2026-12-02");
    let matched_after_midnight: (String, i64) = conn
        .query_row(
            "SELECT trade_date, matched_ledger FROM trades WHERE buy_fill_id = '752170360137'",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!(matched_after_midnight.0, "2026-12-02");
    assert_eq!(matched_after_midnight.1, 1);

    // Account summaries are lifetime.
    let accounts = call(&mut conn, "list_accounts", json!({}));
    assert_eq!(accounts.as_array().unwrap().len(), 1);
    let a = &accounts[0];
    assert_eq!(a["summary"]["preSplitPnlCents"], 186525);
    assert_eq!(a["summary"]["afterSplitPnlCents"], 167872);
    assert_eq!(a["summary"]["tradingDays"], 11);
    assert_eq!(a["latestBalanceCents"], 5186525);
    assert_eq!(a["latestBalanceDate"], "2026-12-21");
    assert_eq!(a["tradeCount"], 146);
    assert_eq!(a["winTradeCount"].as_i64().unwrap() > 0, true);
    assert_eq!(a["lastActivityDate"], "2026-12-21");

    assert_eq!(dash["dataRange"]["start"], "2026-12-01");
    assert_eq!(dash["dataRange"]["end"], "2026-12-21");
    assert_eq!(dash["accounts"].as_array().unwrap().len(), 1);

    let imports = call(&mut conn, "list_imports", json!({}));
    assert_eq!(imports.as_array().unwrap().len(), 1);
    let grp = &imports[0];
    assert_eq!(grp["groupId"], group_id);
    assert_eq!(grp["status"], "committed");
    let files = grp["files"].as_array().unwrap();
    assert_eq!(files.len(), 2);
    let perf_batch = files.iter().find(|f| f["fileName"] == "Performance.csv").unwrap();
    assert_eq!(perf_batch["reportType"], "performance");
    assert_eq!(perf_batch["rowCount"], 146);
    assert_eq!(perf_batch["newCount"], 146);
    assert_eq!(perf_batch["summary"]["grossTradePnlCents"], 258350);
    assert_eq!(perf_batch["summary"]["tradeCount"], 146);
    assert_eq!(perf_batch["summary"]["matchedTrades"], 145);
    assert_eq!(perf_batch["summary"]["unmatchedTrades"], 1);
    assert_eq!(perf_batch["summary"]["zeroPnlTrades"], 1);
    let cash_batch = files.iter().find(|f| f["fileName"] == "Cash History.csv").unwrap();
    assert_eq!(cash_batch["reportType"], "cash_history");
    assert_eq!(cash_batch["rowCount"], 418);
    assert_eq!(cash_batch["newCount"], 418);
    assert_eq!(cash_batch["summary"]["grossTradePnlCents"], 258350);
    assert_eq!(cash_batch["summary"]["commissionCents"], -20770);
    assert_eq!(cash_batch["summary"]["adjustmentCents"], -51055);
    assert_eq!(cash_batch["summary"]["fundingCents"], 5_000_000);
    assert_eq!(cash_batch["summary"]["netPnlCents"], 186525);
    assert_eq!(cash_batch["summary"]["tradeCount"], 145);
    assert_eq!(cash_batch["summary"]["startingBalanceCents"], 0);
    assert_eq!(cash_batch["summary"]["endingBalanceCents"], 5186525);
    assert_eq!(cash_batch["summary"]["balanceChainOk"], true);
    assert_eq!(grp["totals"]["newCount"], 564);

    let detail = call(&mut conn, "get_account_detail", json!({"accountId": account_id}));
    assert_eq!(detail["dailyPnl"].as_array().unwrap().len(), 11);
    assert_eq!(detail["trades"].as_array().unwrap().len(), 146);
    assert_eq!(detail["splitRates"].as_array().unwrap().len(), 1);
    assert_eq!(detail["splitRates"][0]["source"], "account_type");
    assert_eq!(detail["statusHistory"].as_array().unwrap().len(), 1);
    assert_eq!(detail["statusHistory"][0]["status"], "funded");
    assert_eq!(detail["account"]["id"], account_id);
    assert_eq!(detail["imports"].as_array().unwrap().len(), 2);
    let first_daily = &detail["dailyPnl"][0];
    assert_eq!(first_daily["date"], "2026-12-02");
    assert_eq!(first_daily["effectiveSplitBps"], 9000);
    assert_eq!(first_daily["accountId"], account_id);
    assert_eq!(first_daily["afterSplitCents"], 47972);
    let zero_trade = detail["trades"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["buyFillId"] == "752170361105")
        .unwrap();
    assert_eq!(zero_trade["sellFillId"], "752170361123");
    assert_eq!(zero_trade["matchedLedger"], false);
    assert_eq!(zero_trade["pnlCents"], 0);
    assert_eq!(zero_trade["tradeDate"], "2026-12-04");
}

#[test]
fn split_math_negative_rounding_and_resolution() {
    assert_eq!(apply_split(-335, 9000), -302);
    assert_eq!(apply_split(-1, 5000), -1);
    assert_eq!(apply_split(1, 5000), 1);
    assert_eq!(apply_split(-100, 9000), -90);
    assert_eq!(apply_split(53302, 9000), 47972);

    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let type_a = setup_type(&mut conn, &firm_id, "Type A", Some(8500));
    let type_b = setup_type(&mut conn, &firm_id, "Type B", None);
    let acc_a = setup_account(&mut conn, &firm_id, Some(&type_a), "Acc A", "2026-12-01", None);
    let acc_b = setup_account(&mut conn, &firm_id, Some(&type_b), "Acc B", "2026-12-01", None);
    let acc_c = setup_account(&mut conn, &firm_id, Some(&type_a), "Acc C", "2026-12-01", Some(7500));

    let list = call(&mut conn, "list_accounts", json!({}));
    let find = |id: &str| {
        list.as_array()
            .unwrap()
            .iter()
            .find(|a| a["id"] == id)
            .unwrap()
            .clone()
    };
    assert_eq!(find(&acc_a)["currentSplitBps"], 8500);
    assert_eq!(find(&acc_a)["currentSplitSource"], "account_type");
    assert_eq!(find(&acc_b)["currentSplitBps"], 9000);
    assert_eq!(find(&acc_b)["currentSplitSource"], "firm_default");
    assert_eq!(find(&acc_c)["currentSplitBps"], 7500);
    assert_eq!(find(&acc_c)["currentSplitSource"], "account_override");

    // Effective-dated manual override.
    call(
        &mut conn,
        "set_account_split",
        json!({"accountId": acc_a, "effectiveFrom": "2026-12-10", "splitBps": 8000}),
    );
    call(
        &mut conn,
        "save_manual_pnl",
        json!({"accountId": acc_a, "tradeDate": "2026-12-09", "amountCents": 10000, "note": ""}),
    );
    call(
        &mut conn,
        "save_manual_pnl",
        json!({"accountId": acc_a, "tradeDate": "2026-12-10", "amountCents": 10000, "note": ""}),
    );
    let detail_a = call(&mut conn, "get_account_detail", json!({"accountId": acc_a}));
    assert_eq!(detail_a["splitRates"].as_array().unwrap().len(), 2);
    assert_eq!(detail_a["splitRates"][1]["effectiveFrom"], "2026-12-10");
    assert_eq!(detail_a["splitRates"][1]["source"], "account_override");
    let daily = detail_a["dailyPnl"].as_array().unwrap();
    let d1209 = daily.iter().find(|r| r["date"] == "2026-12-09").unwrap();
    let d1210 = daily.iter().find(|r| r["date"] == "2026-12-10").unwrap();
    assert_eq!(d1209["effectiveSplitBps"], 8500);
    assert_eq!(d1209["afterSplitCents"], 8500);
    assert_eq!(d1210["effectiveSplitBps"], 8000);
    assert_eq!(d1210["afterSplitCents"], 8000);

    // Editing firm/type defaults must not rewrite existing accounts.
    let firm_id2 = firm_id.clone();
    call(
        &mut conn,
        "save_firm",
        json!({"id": firm_id2, "name": "Test Firm", "defaultSplitBps": 9200, "notes": "updated"}),
    );
    call(
        &mut conn,
        "save_account_type",
        json!({"id": type_a, "firmId": firm_id, "name": "Type A", "splitBps": 8800}),
    );
    let list2 = call(&mut conn, "list_accounts", json!({}));
    let b2 = list2.as_array().unwrap().iter().find(|a| a["id"] == acc_b).unwrap();
    assert_eq!(b2["currentSplitBps"], 9000);
    assert_eq!(b2["currentSplitSource"], "firm_default");
    let a2 = list2.as_array().unwrap().iter().find(|a| a["id"] == acc_a).unwrap();
    assert_eq!(a2["currentSplitBps"], 8000);
    let c2 = list2.as_array().unwrap().iter().find(|a| a["id"] == acc_c).unwrap();
    assert_eq!(c2["currentSplitBps"], 7500);

    // Sync: override account skipped; non-override accounts updated.
    let sync = call(
        &mut conn,
        "sync_split_defaults",
        json!({"firmId": firm_id, "effectiveFrom": "2026-12-15"}),
    );
    // acc_a latest override -> skipped; acc_b firm default 9000 -> 9200; acc_c override -> skipped
    assert_eq!(sync["updated"], 1);
    let detail_b = call(&mut conn, "get_account_detail", json!({"accountId": acc_b}));
    assert_eq!(detail_b["splitRates"].as_array().unwrap().len(), 2);
    let latest = &detail_b["splitRates"][1];
    assert_eq!(latest["effectiveFrom"], "2026-12-15");
    assert_eq!(latest["splitBps"], 9200);
    assert_eq!(latest["source"], "firm_default");
    // Same sync again is a no-op.
    let sync2 = call(
        &mut conn,
        "sync_split_defaults",
        json!({"firmId": firm_id, "effectiveFrom": "2026-12-15"}),
    );
    assert_eq!(sync2["updated"], 0);

    // Plan split sync for a non-override account using account_type source.
    let type_c = setup_type(&mut conn, &firm_id, "Type C", Some(7000));
    let acc_d = setup_account(&mut conn, &firm_id, Some(&type_c), "Acc D", "2026-12-01", None);
    call(
        &mut conn,
        "save_account_type",
        json!({"id": type_c, "firmId": firm_id, "name": "Type C", "splitBps": 7500}),
    );
    let sync3 = call(
        &mut conn,
        "sync_split_defaults",
        json!({"firmId": firm_id, "effectiveFrom": "2026-12-16"}),
    );
    assert_eq!(sync3["updated"], 1);
    let detail_d = call(&mut conn, "get_account_detail", json!({"accountId": acc_d}));
    let latest_d = detail_d["splitRates"].as_array().unwrap().last().unwrap().clone();
    assert_eq!(latest_d["effectiveFrom"], "2026-12-16");
    assert_eq!(latest_d["splitBps"], 7500);
    assert_eq!(latest_d["source"], "account_type");

    // Invalid split is rejected.
    let err = call_err(
        &mut conn,
        "set_account_split",
        json!({"accountId": acc_a, "effectiveFrom": "2026-12-20", "splitBps": 12000}),
    );
    assert!(err.contains("分成比例"));
}

#[test]
fn status_switch_history() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct = call(
        &mut conn,
        "create_account",
        json!({
            "firmId": firm_id,
            "name": "Eval Account",
            "sizeCents": 2_500_000,
            "status": "eval",
            "openedOn": "2026-12-01",
        }),
    );
    let id = acct["id"].as_str().unwrap().to_string();
    assert_eq!(acct["status"], "eval");
    for st in ["funded", "live", "blown"] {
        let res = call(&mut conn, "set_account_status", json!({"accountId": id, "status": st}));
        assert_eq!(res["status"], st);
    }
    // Same status again does not add a history row.
    call(&mut conn, "set_account_status", json!({"accountId": id, "status": "blown"}));
    let detail = call(&mut conn, "get_account_detail", json!({"accountId": id}));
    let hist = detail["statusHistory"].as_array().unwrap();
    assert_eq!(hist.len(), 4);
    assert_eq!(hist[0]["status"], "blown");
    assert_eq!(hist[3]["status"], "eval");
    let boot = call(&mut conn, "get_bootstrap", json!({}));
    assert_eq!(boot["counts"]["activeAccounts"], 0);

    // closedOn is independent of status; switching back to eval makes it active again.
    let updated = call(
        &mut conn,
        "update_account",
        json!({
            "id": id,
            "firmId": firm_id,
            "name": "Eval Account",
            "sizeCents": 2_500_000,
            "openedOn": "2026-12-01",
            "closedOn": "2026-12-10",
            "notes": "paused",
        }),
    );
    assert_eq!(updated["status"], "blown");
    assert_eq!(updated["closedOn"], "2026-12-10");
    let eval_again = call(&mut conn, "set_account_status", json!({"accountId": id, "status": "eval"}));
    assert_eq!(eval_again["status"], "eval");
    let boot2 = call(&mut conn, "get_bootstrap", json!({}));
    assert_eq!(boot2["counts"]["activeAccounts"], 1);
}

#[test]
fn costs_refunds_firm_level_and_payout_metrics() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);
    call(
        &mut conn,
        "save_manual_pnl",
        json!({"accountId": acct_id, "tradeDate": "2026-12-02", "amountCents": 100000, "note": "manual"}),
    );

    let c1 = call(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "category": "purchase", "amountCents": 50000, "incurredOn": "2026-12-01", "note": "buy"}),
    );
    assert_eq!(c1["firmId"], firm_id);
    assert_eq!(c1["accountName"], "Main");
    assert_eq!(c1["firmName"], "Test Firm");
    let c2 = call(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "category": "refund", "amountCents": 10000, "incurredOn": "2026-12-02", "note": "rebate"}),
    );
    assert_eq!(c2["category"], "refund");
    let c3 = call(
        &mut conn,
        "save_cost",
        json!({"firmId": firm_id, "category": "data", "amountCents": 2000, "incurredOn": "2026-12-02", "note": "platform"}),
    );
    assert!(c3["accountId"].is_null());
    assert_eq!(c3["firmId"], firm_id);

    // Validation checks.
    assert!(call_err(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "category": "other", "amountCents": 0, "incurredOn": "2026-12-02"})
    )
    .contains("大于 0"));
    assert!(call_err(
        &mut conn,
        "save_cost",
        json!({"category": "other", "amountCents": 100, "incurredOn": "2026-12-02"})
    )
    .contains("必须关联"));
    let other_firm = setup_firm(&mut conn, 8000);
    assert!(call_err(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "firmId": other_firm, "category": "other", "amountCents": 100, "incurredOn": "2026-12-02"})
    )
    .contains("不匹配"));

    // Split change on 12/07 affects payout expected split by paidOn.
    call(
        &mut conn,
        "set_account_split",
        json!({"accountId": acct_id, "effectiveFrom": "2026-12-07", "splitBps": 8000}),
    );

    let p1 = call(
        &mut conn,
        "save_payout",
        json!({
            "accountId": acct_id, "requestedOn": "2026-12-05", "paidOn": "2026-12-06",
            "grossCents": 50000, "netCents": 45000, "status": "paid", "note": "first"
        }),
    );
    assert_eq!(p1["expectedNetCents"], 45000);
    assert_eq!(p1["expectedSplitBps"], 9000);
    assert_eq!(p1["actualRatioBps"], 9000);
    let p2 = call(
        &mut conn,
        "save_payout",
        json!({
            "accountId": acct_id, "requestedOn": "2026-12-06", "paidOn": "2026-12-07",
            "grossCents": 50000, "netCents": 42500, "status": "paid", "note": "second"
        }),
    );
    assert_eq!(p2["expectedNetCents"], 40000);
    assert_eq!(p2["expectedSplitBps"], 8000);
    assert_eq!(p2["actualRatioBps"], 8500);
    let pending = call(
        &mut conn,
        "save_payout",
        json!({
            "accountId": acct_id, "requestedOn": "2026-12-08",
            "grossCents": 30000, "status": "pending", "note": "pending"
        }),
    );
    assert!(pending["netCents"].is_null());
    assert!(pending["actualRatioBps"].is_null());
    let cancelled = call(
        &mut conn,
        "save_payout",
        json!({
            "accountId": acct_id, "requestedOn": "2026-12-09",
            "grossCents": 10000, "status": "cancelled", "note": "cancelled"
        }),
    );
    assert_eq!(cancelled["status"], "cancelled");

    // Paid requires paidOn and netCents.
    assert!(call_err(
        &mut conn,
        "save_payout",
        json!({"accountId": acct_id, "requestedOn": "2026-12-05", "grossCents": 1000, "status": "paid"})
    )
    .contains("到账"));
    assert!(call_err(
        &mut conn,
        "save_payout",
        json!({"accountId": acct_id, "requestedOn": "2026-12-05", "paidOn": "2026-12-06", "grossCents": 1000, "status": "paid"})
    )
    .contains("实际到账"));

    let dash = call(&mut conn, "get_dashboard", json!({}));
    let s = &dash["summary"];
    assert_eq!(s["totalCostsCents"], 42000);
    assert_eq!(s["paidOutCents"], 87500);
    assert_eq!(s["paidOutGrossCents"], 100000);
    assert_eq!(s["pendingOutCents"], 30000);
    assert_eq!(s["cashNetCents"], 45500);
    assert_eq!(s["preSplitPnlCents"], 100000);
    assert_eq!(s["afterSplitPnlCents"], 90000);
    assert_eq!(s["preSplitNetCents"], 58000);
    assert_eq!(s["afterSplitNetCents"], 48000);
    assert_eq!(s["tradingDays"], 1);

    // Account summary excludes firm-level cost and paid/pending filters to account.
    let accounts = call(&mut conn, "list_accounts", json!({}));
    let a = &accounts[0];
    assert_eq!(a["summary"]["totalCostsCents"], 40000);
    assert_eq!(a["summary"]["preSplitNetCents"], 60000);
    assert_eq!(a["summary"]["afterSplitNetCents"], 50000);
    assert_eq!(a["summary"]["cashNetCents"], 47500);
}

#[test]
fn account_detail_and_ledger_costs_exclusions() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);
    call(
        &mut conn,
        "save_manual_pnl",
        json!({"accountId": acct_id, "tradeDate": "2026-12-02", "amountCents": 100000, "note": "manual"}),
    );
    call(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "category": "purchase", "amountCents": 50000, "incurredOn": "2026-12-01", "note": "buy"}),
    );
    call(
        &mut conn,
        "save_cost",
        json!({"accountId": acct_id, "category": "refund", "amountCents": 10000, "incurredOn": "2026-12-02", "note": "rebate"}),
    );
    call(
        &mut conn,
        "save_cost",
        json!({"firmId": firm_id, "category": "data", "amountCents": 2000, "incurredOn": "2026-12-02", "note": "platform"}),
    );

    let detail = call(&mut conn, "get_account_detail", json!({"accountId": acct_id}));
    assert_eq!(detail["costs"].as_array().unwrap().len(), 2);
    assert_eq!(detail["costs"][0]["incurredOn"], "2026-12-02");
    assert_eq!(detail["manualPnl"].as_array().unwrap().len(), 1);
    let ledger = call(&mut conn, "list_cash_ledger", json!({}));
    assert_eq!(ledger["costs"].as_array().unwrap().len(), 3);
    assert_eq!(ledger["payouts"].as_array().unwrap().len(), 0);

    let dash = call(&mut conn, "get_dashboard", json!({}));
    assert_eq!(dash["summary"]["totalCostsCents"], 42000);
    assert_eq!(dash["summary"]["preSplitNetCents"], 58000);
    assert_eq!(dash["summary"]["afterSplitNetCents"], 48000);
    assert_eq!(dash["summary"]["cashNetCents"], -42000);
    let firm_row = &dash["firms"][0];
    assert_eq!(firm_row["accountCount"], 1);
    assert_eq!(firm_row["activeAccountCount"], 1);
    assert_eq!(firm_row["totalCostsCents"], 42000);
    assert_eq!(firm_row["preSplitPnlCents"], 100000);
    assert_eq!(firm_row["afterSplitPnlCents"], 90000);
    assert_eq!(firm_row["cashNetCents"], -42000);
    let cf = &dash["cashFlows"];
    assert_eq!(cf[0]["date"], "2026-12-01");
    assert_eq!(cf[0]["costsCents"], 50000);
    assert_eq!(cf[0]["netCents"], -50000);
    assert_eq!(cf[1]["date"], "2026-12-02");
    assert_eq!(cf[1]["costsCents"], -8000);
    assert_eq!(cf[1]["netCents"], 8000);

    // Date filter.
    let feb = call(
        &mut conn,
        "get_dashboard",
        json!({"from": "2026-12-02", "to": "2026-12-02"}),
    );
    assert_eq!(feb["summary"]["totalCostsCents"], -8000);
    assert_eq!(feb["summary"]["preSplitPnlCents"], 100000);
    assert_eq!(feb["summary"]["afterSplitPnlCents"], 90000);
    assert_eq!(feb["summary"]["cashNetCents"], 8000);
    assert_eq!(feb["summary"]["tradingDays"], 1);
    assert_eq!(feb["summary"]["from"], "2026-12-02");
    assert_eq!(feb["summary"]["to"], "2026-12-02");
    assert_eq!(feb["dailyPnl"].as_array().unwrap().len(), 1);
    assert_eq!(feb["cashFlows"].as_array().unwrap().len(), 1);
    assert_eq!(feb["accounts"][0]["summary"]["preSplitPnlCents"], 100000);
    // Empty range still returns lifetime account summaries.
    let empty = call(
        &mut conn,
        "get_dashboard",
        json!({"from": "2027-01-01", "to": "2027-01-02"}),
    );
    assert_eq!(empty["summary"]["tradingDays"], 0);
    assert_eq!(empty["summary"]["preSplitPnlCents"], 0);
    assert_eq!(empty["summary"]["totalCostsCents"], 0);
    assert_eq!(empty["dailyPnl"].as_array().unwrap().len(), 0);
    assert_eq!(empty["accounts"][0]["summary"]["preSplitPnlCents"], 100000);
    assert!(call_err(&mut conn, "get_dashboard", json!({"from": "2026-12-10", "to": "2026-12-01"})).contains("不能晚于"));
    assert!(call_err(&mut conn, "get_dashboard", json!({"from": "2026-13-01"})).contains("日期"));
}

#[test]
fn date_filtered_sample_dashboard() {
    let mut conn = fresh();
    call(&mut conn, "seed_demo", json!({}));
    let one = call(
        &mut conn,
        "get_dashboard",
        json!({"from": "2026-12-02", "to": "2026-12-02"}),
    );
    let s = &one["summary"];
    assert_eq!(s["preSplitPnlCents"], 53302);
    assert_eq!(s["afterSplitPnlCents"], 47972);
    assert_eq!(s["tradingDays"], 1);
    assert_eq!(s["profitableDays"], 1);
    assert_eq!(s["lossDays"], 0);
    assert_eq!(one["dailyPnl"].as_array().unwrap().len(), 1);
    assert_eq!(one["accounts"][0]["summary"]["preSplitPnlCents"], 186525);
    assert_eq!(one["dataRange"]["start"], "2026-12-01");
    assert_eq!(one["dataRange"]["end"], "2026-12-21");

    let week = call(
        &mut conn,
        "get_dashboard",
        json!({"from": "2026-12-07", "to": "2026-12-11"}),
    );
    let ws = &week["summary"];
    assert_eq!(ws["tradingDays"], 5);
    assert_eq!(ws["profitableDays"], 2);
    assert_eq!(ws["lossDays"], 3);
    let dates: Vec<&str> = week["dailyPnl"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["date"].as_str().unwrap())
        .collect();
    assert_eq!(
        dates,
        vec!["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]
    );
}

#[test]
fn performance_only_estimate_and_no_double_count() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);

    // Performance only, explicitly assigned.
    let perf_req = json!({
        "files": [{"fileName": "Performance.csv", "content": sample_perf()}],
        "performanceAssignments": {"Performance.csv": acct_id},
    });
    let preview = call(&mut conn, "preview_import", perf_req.clone());
    assert_eq!(preview["canCommit"], true, "{preview}");
    assert_eq!(preview["files"][0]["reportType"], "performance");
    assert_eq!(preview["files"][0]["newCount"], 146);
    assert_eq!(preview["totals"]["newTrades"], 146);
    assert_eq!(preview["totals"]["newCashEvents"], 0);
    assert_eq!(preview["files"][0]["summary"]["matchedTrades"], 0);
    assert_eq!(preview["files"][0]["summary"]["unmatchedTrades"], 146);
    assert_eq!(preview["files"][0]["summary"]["zeroPnlTrades"], 1);
    assert_eq!(preview["files"][0]["periodStart"], "2026-12-02");
    assert_eq!(preview["files"][0]["periodEnd"], "2026-12-21");
    let commit = call(&mut conn, "commit_import", perf_req);
    assert_eq!(commit["newTrades"], 146);
    assert_eq!(commit["newCashEvents"], 0);

    let detail = call(&mut conn, "get_account_detail", json!({"accountId": acct_id}));
    let s = &detail["account"]["summary"];
    assert_eq!(s["grossTradePnlCents"], 258350);
    assert_eq!(s["preSplitPnlCents"], 258350);
    assert_eq!(s["hasEstimatedDays"], true);
    let daily = detail["dailyPnl"].as_array().unwrap();
    assert!(!daily.is_empty());
    let expected_after: i64 = daily
        .iter()
        .map(|r| r["afterSplitCents"].as_i64().unwrap())
        .sum();
    let sum_from_apply: i64 = daily
        .iter()
        .map(|r| {
            let row = &r;
            apply_split(row["preSplitCents"].as_i64().unwrap(), 9000)
        })
        .sum();
    assert_eq!(expected_after, sum_from_apply);
    assert_eq!(s["afterSplitPnlCents"], expected_after);
    for row in daily {
        assert_eq!(row["isEstimated"], true);
        assert_eq!(row["sources"], json!(["trades"]));
    }
    // Unmatched zero-P&L trade still creates its estimated day row on 12/04.
    let d1204 = daily.iter().find(|r| r["date"] == "2026-12-04").unwrap();
    assert_eq!(d1204["preSplitCents"].as_i64().unwrap() > 0, true);

    // Import authoritative Cash History for the same account; estimates vanish.
    let cash_req = json!({
        "files": [{"fileName": "Cash History.csv", "content": sample_cash()}],
        "resolutions": {"PAAPEX2514430000043": {"mode": "existing", "accountId": acct_id}},
    });
    let preview2 = call(&mut conn, "preview_import", cash_req.clone());
    assert_eq!(preview2["canCommit"], true, "{preview2}");
    assert_eq!(preview2["files"][0]["summary"]["matchedTrades"], 0);
    call(&mut conn, "commit_import", cash_req);

    let detail2 = call(&mut conn, "get_account_detail", json!({"accountId": acct_id}));
    let s2 = &detail2["account"]["summary"];
    assert_eq!(s2["preSplitPnlCents"], 186525);
    assert_eq!(s2["afterSplitPnlCents"], 167872);
    assert_eq!(s2["tradingDays"], 11);
    assert_eq!(s2["hasEstimatedDays"], false);
    let d2 = detail2["dailyPnl"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["date"] == "2026-12-02")
        .unwrap();
    assert_eq!(d2["preSplitCents"], 53302);
    assert_eq!(d2["isEstimated"], false);
    assert_eq!(d2["sources"], json!(["ledger"]));
    assert_eq!(detail2["trades"].as_array().unwrap().len(), 146);
}

#[test]
fn partial_cash_coverage_estimates_only_outside_range() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);

    // First 17 lines = header + all 12/01 and 12/02 cash rows.
    let partial: String = sample_cash().lines().take(17).collect::<Vec<_>>().join("\n");
    let req1 = json!({
        "files": [{"fileName": "Cash-partial.csv", "content": partial}],
        "resolutions": {"PAAPEX2514430000043": {"mode": "existing", "accountId": acct_id}},
    });
    let p1 = call(&mut conn, "preview_import", req1.clone());
    assert_eq!(p1["canCommit"], true, "{p1}");
    assert_eq!(p1["files"][0]["newCount"], 16);
    assert_eq!(p1["files"][0]["summary"]["balanceChainOk"], true);
    call(&mut conn, "commit_import", req1);

    let req2 = json!({
        "files": [{"fileName": "Performance.csv", "content": sample_perf()}],
        "performanceAssignments": {"Performance.csv": acct_id},
    });
    let p2 = call(&mut conn, "preview_import", req2.clone());
    assert_eq!(p2["canCommit"], true, "{p2}");
    assert_eq!(p2["files"][0]["summary"]["matchedTrades"], 5, "five trades inside coverage");
    call(&mut conn, "commit_import", req2);

    let detail = call(&mut conn, "get_account_detail", json!({"accountId": acct_id}));
    let daily = detail["dailyPnl"].as_array().unwrap();
    let d1202 = daily.iter().find(|r| r["date"] == "2026-12-02").unwrap();
    assert_eq!(d1202["preSplitCents"], 53302);
    assert_eq!(d1202["isEstimated"], false);
    assert_eq!(d1202["sources"], json!(["ledger"]));
    let d1203 = daily.iter().find(|r| r["date"] == "2026-12-03").unwrap();
    assert_eq!(d1203["isEstimated"], true);
    assert_eq!(d1203["sources"], json!(["trades"]));
    // 12/01 funding only has no daily P&L row.
    assert!(daily.iter().all(|r| r["date"] != "2026-12-01"));
    let s = &detail["account"]["summary"];
    assert_eq!(s["tradingDays"].as_i64().unwrap(), daily.len() as i64);
    assert_eq!(s["hasEstimatedDays"], true);
}

#[test]
fn overlap_reimport_and_rollback_semantics() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);

    let req = json!({
        "files": [
            {"fileName": "Performance.csv", "content": sample_perf()},
            {"fileName": "Cash History.csv", "content": sample_cash()}
        ],
        "resolutions": {"PAAPEX2514430000043": {"mode": "existing", "accountId": acct_id}},
        "performanceAssignments": {"Performance.csv": acct_id},
    });
    let preview = call(&mut conn, "preview_import", req.clone());
    assert_eq!(preview["canCommit"], true, "{preview}");
    assert_eq!(preview["totals"]["newCashEvents"], 418);
    assert_eq!(preview["totals"]["newTrades"], 146);
    assert!(preview["externalAccounts"][0]["existingAccountId"].is_null());
    let commit = call(&mut conn, "commit_import", req.clone());
    assert_eq!(commit["newCashEvents"], 418);
    assert_eq!(commit["newTrades"], 146);
    let group_id = commit["groupId"].as_str().unwrap().to_string();

    // Exact byte-identical re-import is alreadyImported and blocked.
    let preview_again = call(&mut conn, "preview_import", req.clone());
    assert_eq!(preview_again["canCommit"], false);
    assert_eq!(preview_again["files"][0]["alreadyImported"], true);
    assert_eq!(preview_again["files"][1]["alreadyImported"], true);
    assert_eq!(preview_again["totals"]["newRows"], 0);
    assert_eq!(preview_again["files"][1]["duplicateCount"], 418);
    assert!(preview_again["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .any(|w| w.as_str().unwrap().contains("不会重复导入")));
    assert!(preview_again["blockingReasons"]
        .as_array()
        .unwrap()
        .iter()
        .any(|w| w.as_str().unwrap().contains("没有可导入")));
    let err = call_err(&mut conn, "commit_import", req.clone());
    assert!(err.contains("无法导入"), "{err}");

    // Rollback removes rows and allows the same hash to be committed again.
    let rb = call(&mut conn, "rollback_import", json!({"groupId": group_id}));
    assert_eq!(rb["removedCashEvents"], 418);
    assert_eq!(rb["removedTrades"], 146);
    let counts: (i64, i64) = (
        conn.query_row("SELECT COUNT(*) FROM cash_events", [], |r| r.get(0)).unwrap(),
        conn.query_row("SELECT COUNT(*) FROM trades", [], |r| r.get(0)).unwrap(),
    );
    assert_eq!(counts, (0, 0));
    // Rolling back twice is a safe no-op.
    let rb2 = call(&mut conn, "rollback_import", json!({"groupId": group_id}));
    assert_eq!(rb2["removedCashEvents"], 0);
    assert!(call_err(&mut conn, "rollback_import", json!({"groupId": "missing"})).contains("不存在"));
    let imports = call(&mut conn, "list_imports", json!({}));
    assert_eq!(imports[0]["status"], "rolled_back");
    assert_eq!(imports[0]["files"][0]["status"], "rolled_back");

    let preview_retry = call(&mut conn, "preview_import", req.clone());
    assert_eq!(preview_retry["canCommit"], true, "{preview_retry}");
    assert_eq!(preview_retry["files"][0]["alreadyImported"], false);
    assert_eq!(preview_retry["totals"]["newRows"], 564);
    let commit2 = call(&mut conn, "commit_import", req.clone());
    assert_eq!(commit2["newCashEvents"], 418);
    assert_eq!(commit2["newTrades"], 146);
    let dash = call(&mut conn, "get_dashboard", json!({}));
    assert_eq!(dash["summary"]["preSplitPnlCents"], 186525);
    assert_eq!(dash["summary"]["afterSplitPnlCents"], 167872);

    // Overlapping partial files: split sample cash rows.
    let mut conn2 = fresh();
    let firm2 = setup_firm(&mut conn2, 9000);
    let acct2 = setup_account(&mut conn2, &firm2, None, "Second", "2026-12-01", None);
    let lines: Vec<&str> = sample_cash().lines().collect();
    let header = lines[0];
    let first_file = format!("{}\n{}\n", header, lines[1..101].join("\n"));
    let overlap_file = format!("{}\n{}\n", header, lines[51..201].join("\n"));
    let r1 = json!({
        "files": [{"fileName": "cash-1.csv", "content": first_file}],
        "resolutions": {"PAAPEX2514430000043": {"mode": "existing", "accountId": acct2}},
    });
    let r2 = json!({
        "files": [{"fileName": "cash-2.csv", "content": overlap_file}],
    });
    let p1 = call(&mut conn2, "preview_import", r1.clone());
    assert_eq!(p1["files"][0]["newCount"], 100);
    call(&mut conn2, "commit_import", r1);
    let p2 = call(&mut conn2, "preview_import", r2.clone());
    assert_eq!(p2["externalAccounts"][0]["existingAccountId"], acct2);
    assert_eq!(p2["files"][0]["rowCount"], 150);
    assert_eq!(p2["files"][0]["newCount"], 100);
    assert_eq!(p2["files"][0]["duplicateCount"], 50);
    assert_eq!(p2["canCommit"], true);
    let c2 = call(&mut conn2, "commit_import", r2.clone());
    assert_eq!(c2["newCashEvents"], 100);
    assert_eq!(c2["duplicateRows"], 50);
    let total_events: i64 = conn2
        .query_row("SELECT COUNT(*) FROM cash_events", [], |r| r.get(0))
        .unwrap();
    assert_eq!(total_events, 200);
    // Re-importing the overlapping file again adds nothing.
    let p2b = call(&mut conn2, "preview_import", r2);
    assert_eq!(p2b["canCommit"], false);
    assert_eq!(p2b["files"][0]["alreadyImported"], true);
}

#[test]
fn csv_parsing_edge_cases() {
    assert_eq!(parse_money_cents("$62.50"), Some(6250));
    assert_eq!(parse_money_cents("$(37.50)"), Some(-3750));
    assert_eq!(parse_money_cents("($1,234.56)"), Some(-123456));
    assert_eq!(parse_money_cents("-1.55"), Some(-155));
    assert_eq!(parse_money_cents("50,000.00"), Some(5_000_000));
    assert_eq!(parse_money_cents("$0.00"), Some(0));
    assert_eq!(parse_money_cents("abc"), None);

    assert_eq!(
        parse_tradovate_timestamp("12/03/2026 00:35:37").as_deref(),
        Some("2026-12-03T00:35:37")
    );
    assert_eq!(
        parse_tradovate_timestamp("12/04/2026 23:19:14").as_deref(),
        Some("2026-12-04T23:19:14")
    );
    assert_eq!(parse_tradovate_timestamp("13/40/2026 25:00:00"), None);

    assert_eq!(parse_duration_sec("3min 48sec"), Some(228));
    assert_eq!(parse_duration_sec("45sec"), Some(45));
    assert_eq!(parse_duration_sec("1min 44sec"), Some(104));
    assert_eq!(parse_duration_sec("1h 1min 57sec"), Some(3717));
    assert_eq!(parse_duration_sec("30min 3sec"), Some(1803));
    assert_eq!(parse_duration_sec("2min "), Some(120));
    assert_eq!(parse_duration_sec("36sec"), Some(36));
    assert_eq!(parse_duration_sec("0sec"), Some(0));

    let rows = parse_csv("\u{feff}a,b,c\r\n\"x, y\",\"he said \"\"hi\"\"\",3\r\n\r\n");
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0], vec!["a", "b", "c"]);
    assert_eq!(rows[1], vec!["x, y", "he said \"hi\"", "3"]);
}

#[test]
fn multi_account_cash_history_unknown_types_and_bindings() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let type_id = setup_type(&mut conn, &firm_id, "Plan 85", Some(8500));

    let content = "\u{feff}Account,Transaction ID,Timestamp,Date,Delta,Amount,Cash Change Type,Currency,Contract\r\n\
EXT1,1,12/02/2026 10:00:00,2026-12-02,\"10,000.00\",\"10,000.00\", Fund Transaction,USD,\r\n\
EXT1,2,12/02/2026 10:01:00,2026-12-02,-1.50,\"9,998.50\", Commission,USD,MNQZ6\r\n\
EXT1,3,12/02/2026 10:02:00,2026-12-02,25.00,\"10,023.50\", Trade Paired,USD,MNQZ6\r\n\
EXT1,4,12/02/2026 10:03:00,2026-12-02,-2.00,\"10,021.50\", Mystery Fee,USD,MNQZ6\r\n\
EXT1,5,12/02/2026 10:04:00,2026-12-02,0.25,\"10,021.75\", Cash Rebate,USD,MNQZ6\r\n\
EXT2,6,12/02/2026 11:00:00,2026-12-02,\"5,000.00\",\"5,000.00\", Fund Transaction,USD,\r\n\
EXT2,7,12/02/2026 11:01:00,2026-12-02,-1.00,\"4,999.00\", Commission,USD,MNQZ6\r\n";

    let base = json!({
        "files": [{"fileName": "multi.csv", "content": content}],
        "resolutions": {
            "EXT1": {
                "mode": "create", "firmId": firm_id, "name": "Acc One",
                "accountTypeId": type_id, "sizeCents": 1_000_000
            },
            "EXT2": {
                "mode": "create", "firmId": firm_id, "name": "Acc Two",
                "sizeCents": 2_000_000, "status": "eval"
            }
        }
    });
    let p = call(&mut conn, "preview_import", base.clone());
    assert_eq!(p["canCommit"], false);
    assert_eq!(p["externalAccounts"].as_array().unwrap().len(), 2);
    assert_eq!(p["externalAccounts"][0]["externalId"], "EXT1");
    assert_eq!(p["externalAccounts"][0]["rowCount"], 5);
    assert_eq!(p["externalAccounts"][0]["periodStart"], "2026-12-02");
    assert_eq!(p["externalAccounts"][0]["suggestedName"], "Acc One");
    assert_eq!(p["files"][0]["accountExternalId"], serde_json::Value::Null);
    assert_eq!(p["files"][0]["rowCount"], 7);
    let unknowns = p["unknownCashTypes"].as_array().unwrap();
    assert_eq!(unknowns.len(), 2);
    let rebound = unknowns.iter().find(|u| u["rawType"] == "Cash Rebate").unwrap();
    assert_eq!(rebound["count"], 1);
    assert_eq!(rebound["totalCents"], 25);
    let mystery = unknowns.iter().find(|u| u["rawType"] == "Mystery Fee").unwrap();
    assert_eq!(mystery["count"], 1);
    assert_eq!(mystery["totalCents"], -200);
    assert!(p["blockingReasons"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r.as_str().unwrap().contains("未映射")));

    let mut mapped = base.clone();
    mapped["typeMappings"] = json!({"Mystery Fee": "other_fee", "Cash Rebate": "other_income"});
    let p2 = call(&mut conn, "preview_import", mapped.clone());
    assert_eq!(p2["canCommit"], true, "{p2}");
    assert_eq!(p2["unknownCashTypes"].as_array().unwrap().len(), 0);
    assert_eq!(p2["files"][0]["newCount"], 7);
    assert_eq!(p2["files"][0]["summary"]["balanceChainOk"], true);
    assert_eq!(p2["files"][0]["summary"]["startingBalanceCents"], 0);
    assert_eq!(p2["files"][0]["summary"]["endingBalanceCents"], 1502075);
    assert_eq!(p2["files"][0]["summary"]["otherCents"], -175);
    assert_eq!(p2["files"][0]["summary"]["grossTradePnlCents"], 2500);
    assert_eq!(p2["files"][0]["summary"]["commissionCents"], -250);
    assert_eq!(p2["files"][0]["summary"]["netPnlCents"], 2075);
    let commit = call(&mut conn, "commit_import", mapped);
    assert_eq!(commit["newCashEvents"], 7);
    let created = commit["accountsCreated"].as_array().unwrap();
    assert_eq!(created.len(), 2);
    let acc_one = created.iter().find(|a| a["name"] == "Acc One").unwrap();
    let acc_two = created.iter().find(|a| a["name"] == "Acc Two").unwrap();
    assert_eq!(acc_one["openedOn"], "2026-12-02");
    assert_eq!(acc_one["status"], "funded");
    assert_eq!(acc_one["currentSplitBps"], 8500);
    assert_eq!(acc_one["currentSplitSource"], "account_type");
    assert_eq!(acc_two["status"], "eval");
    assert_eq!(acc_two["currentSplitBps"], 9000);
    assert_eq!(acc_two["currentSplitSource"], "firm_default");
    let id1 = acc_one["id"].as_str().unwrap();
    let id2 = acc_two["id"].as_str().unwrap();
    let d1 = call(&mut conn, "get_account_detail", json!({"accountId": id1}));
    assert_eq!(d1["dailyPnl"][0]["preSplitCents"], 2175);
    assert_eq!(d1["dailyPnl"][0]["afterSplitCents"], 1849);
    let d2 = call(&mut conn, "get_account_detail", json!({"accountId": id2}));
    assert_eq!(d2["dailyPnl"][0]["preSplitCents"], -100);
    assert_eq!(d2["dailyPnl"][0]["afterSplitCents"], -90);
    let dash = call(&mut conn, "get_dashboard", json!({}));
    assert_eq!(dash["summary"]["preSplitPnlCents"], 2075);
    assert_eq!(dash["summary"]["afterSplitPnlCents"], 1759);
}

#[test]
fn unknown_type_ignore_and_balance_chain_warning() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);
    let content = "Account,Transaction ID,Timestamp,Date,Delta,Amount,Cash Change Type,Currency,Contract\r\n\
EXT,1,12/02/2026 10:00:00,2026-12-02,100.00,100.00, Fund Transaction,USD,\r\n\
EXT,2,12/02/2026 10:01:00,2026-12-02,-5.00,200.00, Commission,USD,MNQZ6\r\n\
EXT,3,12/02/2026 10:02:00,2026-12-02,1.00,201.00, SkipMe,USD,\r\n";
    let req = json!({
        "files": [{"fileName": "odd.csv", "content": content}],
        "resolutions": {"EXT": {"mode": "existing", "accountId": acct_id}},
        "typeMappings": {"SkipMe": "ignore"},
    });
    let p = call(&mut conn, "preview_import", req.clone());
    assert_eq!(p["canCommit"], true, "{p}");
    assert_eq!(p["files"][0]["skippedCount"], 1);
    assert_eq!(p["files"][0]["newCount"], 2);
    assert_eq!(p["files"][0]["summary"]["balanceChainOk"], false);
    assert!(p["files"][0]["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .any(|w| w.as_str().unwrap().contains("余额链")));
    assert_eq!(p["files"][0]["summary"]["startingBalanceCents"], 0);
    assert_eq!(p["files"][0]["summary"]["endingBalanceCents"], 20100);
    let c = call(&mut conn, "commit_import", req);
    assert_eq!(c["newCashEvents"], 2);
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM cash_events", [], |r| r.get(0))
        .unwrap();
    assert_eq!(count, 2);
    let dash = call(&mut conn, "get_dashboard", json!({}));
    // Funding excluded, commission -500 cents ($5.00) only.
    assert_eq!(dash["summary"]["preSplitPnlCents"], -500);
    assert_eq!(dash["summary"]["tradingDays"], 1);
}

#[test]
fn malformed_csv_non_usd_and_performance_binding_errors() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let acct_id = setup_account(&mut conn, &firm_id, None, "Main", "2026-12-01", None);

    // Wrong header.
    let p = call(
        &mut conn,
        "preview_import",
        json!({"files": [{"fileName": "bad.csv", "content": "foo,bar\n1,2\n"}]}),
    );
    assert_eq!(p["canCommit"], false);
    assert!(p["files"][0]["reportType"].is_null());
    assert!(!p["files"][0]["errors"].as_array().unwrap().is_empty());
    assert!(p["errors"].as_array().unwrap().len() > 0);

    // Non-USD row is an error.
    let non_usd = "Account,Transaction ID,Timestamp,Date,Delta,Amount,Cash Change Type,Currency,Contract\n\
EXT,1,12/02/2026 10:00:00,2026-12-02,100.00,100.00, Fund Transaction,EUR,\n";
    let p = call(
        &mut conn,
        "preview_import",
        json!({
            "files": [{"fileName": "eur.csv", "content": non_usd}],
            "resolutions": {"EXT": {"mode": "existing", "accountId": acct_id}},
        }),
    );
    assert_eq!(p["canCommit"], false);
    assert_eq!(p["files"][0]["errorCount"], 1);
    assert_eq!(p["files"][0]["newCount"], 0);
    assert!(p["errors"][0].as_str().unwrap().contains("USD"));

    // Performance with no cash history and no assignment -> needsAccount.
    let p = call(
        &mut conn,
        "preview_import",
        json!({"files": [{"fileName": "Performance.csv", "content": sample_perf()}]}),
    );
    assert_eq!(p["canCommit"], false);
    assert_eq!(p["files"][0]["needsAccount"], true);
    assert!(p["blockingReasons"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r.as_str().unwrap().contains("需要绑定账号")));
    let err = call_err(
        &mut conn,
        "commit_import",
        json!({"files": [{"fileName": "Performance.csv", "content": sample_perf()}]}),
    );
    assert!(err.contains("无法导入"));

    // Malformed performance row blocks commit.
    let bad_perf = "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration\n\
MNQZ6,-2,0,0.25,1,2,1,100,101,$1.00,bad-time,12/02/2026 10:01:00,1min\n";
    let p = call(
        &mut conn,
        "preview_import",
        json!({
            "files": [{"fileName": "badperf.csv", "content": bad_perf}],
            "performanceAssignments": {"badperf.csv": acct_id},
        }),
    );
    assert_eq!(p["canCommit"], false);
    assert_eq!(p["files"][0]["errorCount"], 1);
    assert!(!p["errors"].as_array().unwrap().is_empty());

    // Multi-account cash + Performance: no auto binding, explicit new: binding works.
    let multi = "Account,Transaction ID,Timestamp,Date,Delta,Amount,Cash Change Type,Currency,Contract\n\
E1,1,12/02/2026 10:00:00,2026-12-02,100.00,100.00, Fund Transaction,USD,\n\
E2,2,12/02/2026 10:00:00,2026-12-02,100.00,100.00, Fund Transaction,USD,\n";
    let perf_one = "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration\n\
MNQZ6,-2,0,0.25,10,11,1,100,101,$2.50,12/02/2026 10:00:00,12/02/2026 10:01:00,1min\n";
    let base = json!({
        "files": [
            {"fileName": "multi.csv", "content": multi},
            {"fileName": "p.csv", "content": perf_one}
        ],
        "resolutions": {
            "E1": {"mode": "create", "firmId": firm_id, "name": "E One", "sizeCents": 100000},
            "E2": {"mode": "create", "firmId": firm_id, "name": "E Two", "sizeCents": 100000}
        }
    });
    let p = call(&mut conn, "preview_import", base.clone());
    assert_eq!(p["canCommit"], false);
    let pfile = p["files"].as_array().unwrap().iter().find(|f| f["fileName"] == "p.csv").unwrap();
    assert_eq!(pfile["needsAccount"], true);
    let mut assigned = base.clone();
    assigned["performanceAssignments"] = json!({"p.csv": "new:E1"});
    let p2 = call(&mut conn, "preview_import", assigned.clone());
    assert_eq!(p2["canCommit"], true, "{p2}");
    let pfile2 = p2["files"].as_array().unwrap().iter().find(|f| f["fileName"] == "p.csv").unwrap();
    assert_eq!(pfile2["resolvedAccountId"], "new:E1");
    assert_eq!(pfile2["resolvedAccountName"], "E One");
    let c = call(&mut conn, "commit_import", assigned);
    assert_eq!(c["accountsCreated"].as_array().unwrap().len(), 2);
    let e1 = c["accountsCreated"].as_array().unwrap().iter().find(|a| a["name"] == "E One").unwrap();
    let e1_id = e1["id"].as_str().unwrap();
    let d = call(&mut conn, "get_account_detail", json!({"accountId": e1_id}));
    assert_eq!(d["trades"].as_array().unwrap().len(), 1);
    assert_eq!(d["trades"][0]["buyFillId"], "10");
    assert_eq!(d["trades"][0]["sellFillId"], "11");
}

#[test]
fn combined_totals_do_not_double_count_performance() {
    let mut conn = fresh();
    let firm_id = setup_firm(&mut conn, 9000);
    let perf_account = setup_account(&mut conn, &firm_id, None, "Perf Only", "2026-12-01", None);

    // Performance-only preview keeps its gross/net in totals.
    let perf_only = call(
        &mut conn,
        "preview_import",
        json!({
            "files": [{"fileName": "Performance.csv", "content": sample_perf()}],
            "performanceAssignments": {"Performance.csv": perf_account}
        }),
    );
    assert_eq!(perf_only["canCommit"], true, "{perf_only}");
    assert_eq!(perf_only["totals"]["grossTradePnlCents"], 258350);
    assert_eq!(perf_only["totals"]["netPnlCents"], 258350);
    assert_eq!(perf_only["totals"]["newTrades"], 146);
    assert_eq!(perf_only["totals"]["newCashEvents"], 0);

    // Both files in one request: Cash History is authoritative for the
    // account covered in the same request; Performance only adds trade counts.
    let both = json!({
        "files": [
            {"fileName": "Performance.csv", "content": sample_perf()},
            {"fileName": "Cash History.csv", "content": sample_cash()}
        ],
        "resolutions": {
            "PAAPEX2514430000043": {
                "mode": "create", "firmId": firm_id, "name": "Combined 50K", "sizeCents": 5_000_000
            }
        }
    });
    let preview = call(&mut conn, "preview_import", both.clone());
    assert_eq!(preview["canCommit"], true, "{preview}");
    assert_eq!(preview["totals"]["grossTradePnlCents"], 258350);
    assert_eq!(preview["totals"]["commissionCents"], -20770);
    assert_eq!(preview["totals"]["adjustmentCents"], -51055);
    assert_eq!(preview["totals"]["otherCents"], 0);
    assert_eq!(preview["totals"]["netPnlCents"], 186525);
    assert_eq!(preview["totals"]["newTrades"], 146);
    assert_eq!(preview["totals"]["newCashEvents"], 418);
    // Per-file summaries remain unchanged.
    let pfile = preview["files"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["fileName"] == "Performance.csv")
        .unwrap();
    assert_eq!(pfile["summary"]["grossTradePnlCents"], 258350);
    assert_eq!(pfile["summary"]["netPnlCents"], 258350);
    let cfile = preview["files"]
        .as_array()
        .unwrap()
        .iter()
        .find(|f| f["fileName"] == "Cash History.csv")
        .unwrap();
    assert_eq!(cfile["summary"]["grossTradePnlCents"], 258350);
    assert_eq!(cfile["summary"]["commissionCents"], -20770);
    assert_eq!(cfile["summary"]["adjustmentCents"], -51055);
    assert_eq!(cfile["summary"]["netPnlCents"], 186525);

    let commit = call(&mut conn, "commit_import", both);
    assert_eq!(commit["netPnlCents"], preview["totals"]["netPnlCents"]);
    assert_eq!(commit["netPnlCents"], 186525);
    assert_eq!(commit["newTrades"], 146);
    assert_eq!(commit["newCashEvents"], 418);

    // A Performance file targeting an account NOT covered by the request's
    // Cash History file still contributes to combined totals.
    let mut conn2 = fresh();
    let firm2 = setup_firm(&mut conn2, 9000);
    let acc_a = setup_account(&mut conn2, &firm2, None, "A", "2026-12-01", None);
    let acc_b = setup_account(&mut conn2, &firm2, None, "B", "2026-12-01", None);
    let cash_a = "Account,Transaction ID,Timestamp,Date,Delta,Amount,Cash Change Type,Currency,Contract\n\
EXT-A,1,12/02/2026 10:00:00,2026-12-02,-2.00,98.00, Commission,USD,MNQZ6\n";
    let perf_b = "symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration\n\
MNQZ6,-2,0,0.25,900,901,1,100,101,$10.00,12/02/2026 10:00:00,12/02/2026 10:01:00,1min\n";
    let mixed = json!({
        "files": [
            {"fileName": "cashA.csv", "content": cash_a},
            {"fileName": "perfB.csv", "content": perf_b}
        ],
        "resolutions": {"EXT-A": {"mode": "existing", "accountId": acc_a}},
        "performanceAssignments": {"perfB.csv": acc_b}
    });
    let p = call(&mut conn2, "preview_import", mixed);
    assert_eq!(p["canCommit"], true, "{p}");
    assert_eq!(p["totals"]["grossTradePnlCents"], 1000);
    assert_eq!(p["totals"]["commissionCents"], -200);
    assert_eq!(p["totals"]["netPnlCents"], 800);
    assert_eq!(p["totals"]["newTrades"], 1);
    assert_eq!(p["totals"]["newCashEvents"], 1);
}

#[test]
fn crud_validation_and_errors() {
    let mut conn = fresh();
    assert!(call_err(&mut conn, "save_firm", json!({"name": "", "defaultSplitBps": 9000})).contains("不能为空"));
    assert!(call_err(&mut conn, "save_firm", json!({"name": "X", "defaultSplitBps": 10001})).contains("分成比例"));
    assert!(call_err(&mut conn, "unknown_command", json!({})).contains("未知命令"));
    let firm_id = setup_firm(&mut conn, 9000);
    let type_id = setup_type(&mut conn, &firm_id, "T", Some(8500));
    let acct_id = setup_account(&mut conn, &firm_id, Some(&type_id), "A", "2026-12-01", None);
    assert!(call_err(&mut conn, "delete_firm", json!({"id": firm_id})).contains("仍有账号"));
    assert!(call_err(&mut conn, "delete_account_type", json!({"id": type_id})).contains("仍被账号使用"));
    assert!(call_err(&mut conn, "create_account", json!({
        "firmId": firm_id, "name": "Bad", "sizeCents": 0, "status": "funded", "openedOn": "2026-12-01"
    })).contains("大于 0"));
    assert!(call_err(&mut conn, "create_account", json!({
        "firmId": firm_id, "name": "Bad", "sizeCents": 100, "status": "funded", "openedOn": "2026/12/01"
    })).contains("日期"));
    assert!(call_err(&mut conn, "get_account_detail", json!({"accountId": "nope"})).contains("不存在"));
    assert!(call_err(&mut conn, "delete_cost", json!({"id": "nope"})).contains("不存在"));
    assert!(call_err(&mut conn, "delete_payout", json!({"id": "nope"})).contains("不存在"));
    assert!(call_err(&mut conn, "delete_manual_pnl", json!({"id": "nope"})).contains("不存在"));

    // Initial cost on account creation.
    let acct2 = call(&mut conn, "create_account", json!({
        "firmId": firm_id, "accountTypeId": type_id, "name": "WithCost", "sizeCents": 100000,
        "status": "eval", "openedOn": "2026-12-02",
        "initialCost": {"category": "activation", "amountCents": 5000, "incurredOn": "2026-12-02", "note": "act"}
    }));
    assert_eq!(acct2["name"], "WithCost");
    assert_eq!(acct2["summary"]["totalCostsCents"], 5000);
    let detail = call(&mut conn, "get_account_detail", json!({"accountId": acct2["id"]}));
    assert_eq!(detail["costs"].as_array().unwrap().len(), 1);
    assert_eq!(detail["costs"][0]["category"], "activation");

    // Update cost/payout/manual and delete.
    let cost = call(&mut conn, "save_cost", json!({
        "accountId": acct_id, "category": "monthly", "amountCents": 2000, "incurredOn": "2026-12-03"
    }));
    let cost_id = cost["id"].as_str().unwrap();
    let updated = call(&mut conn, "save_cost", json!({
        "id": cost_id, "accountId": acct_id, "category": "monthly", "amountCents": 2500, "incurredOn": "2026-12-03"
    }));
    assert_eq!(updated["amountCents"], 2500);
    call(&mut conn, "delete_cost", json!({"id": cost_id}));

    let manual = call(&mut conn, "save_manual_pnl", json!({
        "accountId": acct_id, "tradeDate": "2026-12-04", "amountCents": -1500, "note": "adj"
    }));
    let manual_id = manual["id"].as_str().unwrap();
    let list = call(&mut conn, "list_manual_pnl", json!({"accountId": acct_id}));
    assert_eq!(list.as_array().unwrap().len(), 1);
    let updated_m = call(&mut conn, "save_manual_pnl", json!({
        "id": manual_id, "accountId": acct_id, "tradeDate": "2026-12-04", "amountCents": -1200
    }));
    assert_eq!(updated_m["amountCents"], -1200);
    call(&mut conn, "delete_manual_pnl", json!({"id": manual_id}));

    let payout = call(&mut conn, "save_payout", json!({
        "accountId": acct_id, "requestedOn": "2026-12-05", "paidOn": "2026-12-06",
        "grossCents": 10000, "netCents": 9000, "status": "paid"
    }));
    let payout_id = payout["id"].as_str().unwrap();
    let updated_p = call(&mut conn, "save_payout", json!({
        "id": payout_id, "accountId": acct_id, "requestedOn": "2026-12-05", "paidOn": "2026-12-06",
        "grossCents": 20000, "netCents": 18000, "status": "paid"
    }));
    assert_eq!(updated_p["grossCents"], 20000);
    assert_eq!(updated_p["actualRatioBps"], 9000);
    call(&mut conn, "delete_payout", json!({"id": payout_id}));

    // Delete account cleans children; then firm/type can be deleted.
    call(&mut conn, "delete_account", json!({"accountId": acct_id}));
    assert!(call_err(&mut conn, "delete_account", json!({"accountId": acct_id})).contains("不存在"));
    call(&mut conn, "delete_account", json!({"accountId": acct2["id"]}));
    call(&mut conn, "delete_account_type", json!({"id": type_id}));
    call(&mut conn, "delete_firm", json!({"id": firm_id}));
    let boot = call(&mut conn, "get_bootstrap", json!({}));
    assert_eq!(boot["firms"].as_array().unwrap().len(), 0);
    assert_eq!(boot["accounts"].as_array().unwrap().len(), 0);
}
