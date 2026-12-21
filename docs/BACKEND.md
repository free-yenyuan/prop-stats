# PropStats Backend

Local-first Rust backend implementing every command in `ApiCommand` (`src/lib/types.ts`) per `docs/SPEC.md`.

## Layout

- `crates/propstats-core/` — library crate:
  - `db.rs`: SQLite schema + versioned migrations (`PRAGMA user_version`, currently v1). Tables: `firms`, `account_types`, `accounts`, `account_aliases`, `account_split_rates`, `account_status_history`, `costs`, `payouts`, `manual_pnl_entries`, `import_groups`, `import_batches`, `cash_events`, `trades`.
  - `models.rs`: camelCase wire structs/enums matching `src/lib/types.ts`.
  - `csv.rs`: BOM/CRLF/quoted CSV parser, money (`$(...)`, commas, negatives), Tradovate timestamps, duration parser, SHA-256 file hash, report recognition by header.
  - `import.rs`: preview planner, commit inside one transaction, batch grouping, dedupe/overlap, balance chain, unknown type mapping, Performance binding, rollback.
  - `metrics.rs`: per-account-day P&L (ledger + manual + Performance-only estimate outside Cash History coverage), split scaling, costs/refunds, payout expected/actual ratio, date filters, dashboard, account detail.
  - `commands.rs`: single dispatcher `dispatch(&mut Connection, command, &Value) -> Result<Value, String>` and CRUD handlers.
  - `seed.rs`: `seed_demo` using `include_str!` of `samples/Performance.csv` and `samples/Cash History.csv`.
- `server/` — `propstats-server` binary: std-only HTTP API on `127.0.0.1`.
- `src-tauri/` — thin Tauri wrapper: `api_dispatch(command, args)` shares the same dispatcher; DB at `app_data_dir()/propstats.db`, initialized in `setup()`.

## Run commands

HTTP API server (dev/QA):

```bash
cargo run -p propstats-server -- --port 8787 --db ./data/propstats.db
```

- Defaults: `--port 8787`, DB `./propstats.db` (or env `PROPSTATS_DB` when `--db` omitted). `--db :memory:` allowed.
- `--reset` wipes the target dev DB (`.db`, `-wal`, `-shm`) before opening. Parent directories are created.
- Endpoints: `POST /api/:command` with JSON object body, `GET /healthz`, `OPTIONS` preflight. Errors are non-2xx `{"error":"..."}` with Chinese messages. CORS headers are included. Binds `127.0.0.1` only.
- With the server running, switch the frontend: `VITE_API_MODE=http npm run dev` (Vite proxies `/api` to `127.0.0.1:8787`).

Tests and builds:

```bash
cargo test --workspace
cargo check -p propstats
cargo build --workspace
```

Tauri desktop: `npm run tauri dev` / `npm run tauri build` (existing 1440x900 dark window config unchanged).

## Accounting / import notes

- Money is `i64` cents; splits are `i64` basis points. `afterSplit = sign * ((abs(pre)*bps + 5000)/10000)` per account per day; totals sum the per-day rounded values (sample 90% sum = 167872). Costs are never scaled.
- Cash History `Date` is authoritative `trade_date`; trade date for Performance trades matches a `trade_pnl` event by `(account, contract, exit timestamp, signed delta)`, else natural exit date.
- Performance-only estimates count only on dates outside the account's Cash History coverage range `[min(trade_date), max(trade_date)]` of committed `cash_events`.
- Cash History dedupe `(account_id, external_id = Transaction ID)`; Performance dedupe `(account_id, buy_fill_id, sell_fill_id)`. Also dedupes within one request across files. Duplicate row skips are counted; byte-identical files against prior committed batches set `alreadyImported`.
- Unknown cash types block commit unless mapped via `typeMappings`; mapping to `ignore` skips the row. Non-USD rows are row errors.
- `seed_demo` seeds only when `firms` is empty: firm `Apex Trader Funding` (9000 bps), type `Funded 50K` (9000 bps), then imports both embedded samples with a `create` resolution for `PAAPEX2514430000043` named `Apex 50K` (size 5,000,000, opened 2026-12-01, status funded), so one account is created via the import resolution and Performance auto-binds to it.
- `rollback_import` deletes events/trades by batch and marks batches/group `rolled_back`; accounts, aliases, split rows created by that group are kept (deliberate simplification per spec). Re-importing the same file after rollback is allowed because hash idempotency only checks committed batches.
- Editing firm/account-type defaults never rewrites existing account split rates; `sync_split_defaults` updates only accounts whose latest split source is not `account_override` and whose rate differs, returning `{updated}`.
- `delete_firm` is rejected while accounts exist; `delete_account_type` is rejected while accounts use it. Deleting an account cascades its ledger/trades/costs/payouts/manual/splits/aliases and leaves import batches as history with `account_id` nulled.

## Verification status

- 15 integration tests in `crates/propstats-core/tests/backend.rs` cover sample totals (186525 / 167872 / 11 trading days / 7 profitable / 4 loss / balance 5186525 / 418 events / 145 trade_pnl / 146 trades / zero-unmatched), combined-preview totals without double counting (Cash History authoritative for accounts covered in the same request; `commit_import.netPnlCents == preview.totals.netPnlCents`), after-midnight dates, split math + negative rounding, rate resolution/effective dates/override/sync, status history, costs/refunds/firm-level, payout metrics + expected/actual ratio, date filters, Performance-only estimates and partial coverage, overlap/re-import dedupe, rollback, unknown type mapping/ignore, multi-account create resolution + bindings, balance-chain warning, malformed CSV/non-USD/binding errors, CRUD validation.
- HTTP smoke (temp DB, `--reset`): seed_demo -> get_dashboard asserted 186525/167872, 11 days, 7/4, balance 5186525, 146 trades; malformed JSON and unknown command errors verified; server killed afterwards.
