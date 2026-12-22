# PropStats Implementation Spec (v1)

This file is the working contract for all tracks. **`src/lib/types.ts` is canonical for JSON shapes.** Field names are camelCase on the wire; Rust structs use `#[serde(rename_all = "camelCase")]`.

## 1. Product

Local-first Windows desktop app for a prop-firm trader to track:

- prop firms, account types/plans, accounts (manual status switching)
- costs (purchase, activation, reset, monthly, data, other, refunds)
- daily P&L from Tradovate Cash History (authoritative) + Performance trade detail
- payouts (requested/paid/cancelled, gross vs actual net received)
- pre-split vs post-split P&L, cash-truth ("已落袋") result
- manual daily P&L entries for non-imported accounts/days

Stack: **Tauri 2 + React 19 + TypeScript + Vite + Tailwind CSS v4 + Rust (rusqlite/SQLite)**. Single polished dark theme ("dark trading terminal"). UI language: Simplified Chinese (keep Eval/Funded/Live, Tradovate, CSV, P&L terms where natural).

## 2. Architecture & API transport

- Rust core lives in workspace crates; `src-tauri` is a thin Tauri wrapper. A `server` binary exposes the same dispatcher over local HTTP for browser development/QA (`127.0.0.1:8787`).
- One dispatcher: `dispatch(db, command, args_json) -> Result<Value, String>`.
- Tauri command: `api_dispatch(command: String, args: serde_json::Value)`.
- HTTP: `POST /api/:command` with JSON body = args; JSON response = result; errors -> non-2xx `{ "error": "<message>" }` (prefer human-readable Chinese messages).
- Commands are listed in `ApiCommand` (`src/lib/types.ts`).
- Frontend `src/lib/api.ts`:
  - In Tauri (`window.__TAURI_INTERNALS__`): `invoke('api_dispatch', { command, args })`.
  - In browser with `VITE_API_MODE=http`: `fetch('/api/' + command, { method: 'POST', body: JSON.stringify(args) })` (Vite proxies `/api` to `127.0.0.1:8787`).
  - Otherwise: the in-browser mock adapter (`src/lib/mock.ts`) so every UI track can build and test without the backend.
- `VITE_API_MODE=http npm run dev` switches to the real HTTP server when backend is ready.
- Every command takes a single JSON object payload (top-level fields as defined in `types.ts`). No positional params.

### Scripts

- `npm run dev` — Vite on 5173 (mock mode by default).
- `npm run build` — `tsc --noEmit && vite build`.
- `npm test` — Vitest.
- `npm run tauri dev` / `npm run tauri build` — desktop app.
- Backend: `cargo test`; HTTP server binary (document exact command in `README.md` / response), default port 8787, DB path via `--db <path>` (or env `PROPSTATS_DB`), `:memory:` allowed for tests.

## 3. Accounting rules (must match backend & mock)

All money is integer cents (USD). Split rates are basis points (10000 = 100%, 9000 = 90%).

### Split rate resolution
- Firm default (`firms.default_split_bps`), account type override (`account_types.split_bps` nullable), account override.
- Every account has effective-dated rows in `account_split_rates(account_id, effective_from, split_bps, source)`.
  - On create: custom `initialSplitBps` -> source `account_override`; else plan split if non-null -> `account_type`; else firm default -> `firm_default`. Effective from `openedOn`.
  - Manual change via `set_account_split(accountId, effectiveFrom, splitBps)` inserts/replaces a row for that date with source `account_override`.
  - Rate for a date D = row with greatest `effective_from <= D`; if none, earliest row.
  - Editing firm/plan defaults does NOT rewrite existing accounts. `sync_split_defaults(firmId, effectiveFrom)` adds a new effective row for accounts whose latest rate source is **not** `account_override` and whose resolved default differs; returns count updated. UI must make this an explicit action.
- `after_split_cents = round_half_away_from_zero(pre_split_cents * split_bps / 10000)` **per account per day**. Negative daily P&L is scaled by the same rate (user-confirmed).
  - Integer math: `sign * ((abs(pre) * bps + 5000) / 10000)`.
  - Totals are sums of the per-day rounded values so tables/charts add up to the cent.
- Costs are never scaled by split (100% trader-borne).

### Daily P&L (per account, per date)
Sources combined on the same date:
1. **Ledger** (`cash_events` from Cash History, grouped by `trade_date` from the file's `Date` column, NOT the timestamp date):
   - P&L kinds: `trade_pnl` (+), `commission` (delta, negative), `adjustment` (delta), `other_fee`, `other_income`.
   - `funding` and `transfer` are balance-only, excluded from P&L.
2. **Manual** (`manual_pnl_entries.amount_cents`, signed) — always included.
3. **Performance-only estimate** (`trades`): included ONLY for dates NOT covered by any committed Cash History import for that account. Coverage for an account = `[min(trade_date), max(trade_date)]` of its committed `cash_events` (from cash_history batches). Such days add `pnl_cents` as gross, zero fees, and mark `isEstimated = true`, sources include `trades`. If Cash History exists for the date, Performance P&L is never added (prevents double counting).
- Daily row exists when any of the above activity exists (even if net is 0).
- `preSplit = grossTradePnl + commission + adjustment + manual + other`.
- `trade_date` from Cash History is authoritative (e.g. 12/03 00:35 belongs to 2026-12-02).
- `tradingDays` = count of daily rows returned; `profitableDays` = preSplit > 0; `lossDays` = preSplit < 0.

### Costs, payouts, cash truth
- `costs`: amount > 0; `category = 'refund'` subtracts from total costs, all others add. Every cost must have `accountId` or `firmId`; if account is provided, `firmId` must match that account's firm (backend fills/validates). Firm-level costs (accountId null, firmId set) count in firm/global totals but not in any single account's cost total.
- `payouts`: `grossCents` requested/withdrawn, `netCents` actually received. `status = 'paid'` requires `paidOn` and `netCents`; `pending`/`cancelled` excluded from cash metrics. Pending counts in `pendingOutCents` by `requestedOn` (gross). Paid counts in `paidOutCents` by `paidOn` (net) and `paidOutGrossCents` (gross).
  - `expectedNetCents` = round(gross * rate at paidOn ?? requestedOn), `expectedSplitBps` = that rate, `actualRatioBps` = round(net/gross*10000) for paid.
  - Cash truth = paid net payouts − total costs. Never apply split again to payouts.
- `preSplitNetCents = preSplitPnlCents - totalCostsCents`.
- `afterSplitNetCents = afterSplitPnlCents - totalCostsCents`.
- `cashNetCents = paidOutCents - totalCostsCents`.
- Cash ROI = `cashNetCents / totalCostsCents` (display only, computed in the frontend as a signed 1-decimal percent, unclamped; `—` when `totalCostsCents <= 0`).
- Display currency: ledger is always USD. CNY is a display conversion whose rate is refreshed at most once per local day in `src/lib/currency.ts` (ExchangeRate-API → Currency API · jsDelivr → ECB · Frankfurter, all free/key-less, 7s timeout each), cached in localStorage with provider/rate date; a manual override pauses automatic updates until restored. Each conversion rounds half away from zero to CNY cents.
- Date range filter (`from`/`to`, inclusive, YYYY-MM-DD, either optional): filters costs by `incurredOn`, paid payouts by `paidOn`, pending by `requestedOn`, ledger/manual/estimated P&L by trade date. Account list/detail summaries are lifetime (no date filter). Firm breakdown uses the same range. `DashboardResponse.dataRange` = min/max activity dates across all data (or null).
- Dashboard `dailyPnl`: aggregate per date across accounts; `afterSplitCents` = sum of account-day after-split values; `effectiveSplitBps = null`.
- Account detail daily rows: include `accountId`, `effectiveSplitBps` (rate on that date). Account rows sorted date asc for dailyPnl, other lists newest first where sensible.
- `latestBalanceCents`: from account's latest cash event (ordered by occurredAt then externalId numeric) `balanceAfterCents`; `latestBalanceDate` = its trade date. Null if none.
- `winTradeCount` = trades with `pnlCents > 0`. `lastActivityDate` = latest of daily P&L, costs, payouts, trades, manual dates.

### Sample expected numbers (must hold)
`samples/Cash History.csv` (account `PAAPEX2514430000043`):
- Trade Paired +258350, Commission −20770, Adjustment −51055, Funding +5,000,000 cents (excluded from P&L)
- preSplitPnl = **186525** ($1,865.25); daily afterSplit at 90% (rounded per account-day, then summed) = **167872** ($1,678.72). Do NOT round the aggregate (186525*0.9 = 167872.5 -> 167873 would be wrong; totals are sums of per-day rounded rows).
- 11 P&L trading days (12/01 is funding-only and does not create a daily P&L row; dates 12/02,03,04,07,08,09,10,11,17,18,21: 7 profitable, 4 loss days); latest balance **5186525** ($51,865.25)
- 418 cash events; 145 trade_pnl events (zero-P&L trade absent)
- 12/03 00:35 rows and all rows with `Date=2026-12-02` roll to 2026-12-02; e.g. 2026-12-02 preSplit = 53302, afterSplit at 90% = 47972 (or sum of per-day rows: verify exact)
`samples/Performance.csv`:
- 146 trades, gross **258350**; 130 exit timestamps; zero-P&L trade (buyFill 752170361105 / sellFill 752170361123, exit 12/04 23:19:14) has no Trade Paired row; totals match exactly.
- With both files imported in coverage, daily totals come from Cash History only (not 2×).

## 4. Account lifecycle

`AccountStatus = eval | funded | live | blown | closed` (Eval, Funded, Live, 已爆仓, 已关闭). User switches freely via `set_account_status`; no forced transitions. Record each change in `account_status_history` (also record initial status at create). `activeAccountCount` = status in (eval, funded, live). `closed_on` is optional/independent of status. Status switches must be quick in UI (account header menu/segmented control; update optimistically or invalidate + toast).

## 5. Tradovate import

Supported reports (detected by header, not filename):
- **Performance.csv**: `symbol, _priceFormat, _priceFormatType, _tickSize, buyFillId, sellFillId, qty, buyPrice, sellPrice, pnl, boughtTimestamp, soldTimestamp, duration`.
  - `pnl`: `$62.50`, `$(37.50)` -> cents (negative for parentheses).
  - timestamps `MM/DD/YYYY HH:mm:ss` -> ISO local `YYYY-MM-DDTHH:mm:ss`; `exitAt = max(boughtAt, soldAt)`; duration strings like `3min 48sec`, `45sec`, `1min 44sec` -> seconds; buy/sell prices keep as string.
  - No account column: Performance file binds to an account via `performanceAssignments[fileName]` or auto-binding heuristic (below).
  - Dedupe key: `(account_id, buy_fill_id, sell_fill_id)`.
  - Trade date: if matched to a trade_pnl cash event (same account, contract, exit timestamp, signed delta) use that event's trade_date; else natural date of exitAt. `matchedLedger` boolean.
- **Cash History.csv**: `Account, Transaction ID, Timestamp, Date, Delta, Amount, Cash Change Type, Currency, Contract`.
  - Trim whitespace around values (types have leading spaces).
  - `Date` is trade date `YYYY-MM-DD`; `Timestamp` `MM/DD/YYYY HH:mm:ss` -> `occurredAt` ISO local.
  - `Delta` signed; `Amount` running balance after transaction; `Currency` must be USD (non-USD rows are errors).
  - Known types: `Trade Paired` -> trade_pnl, `Commission` -> commission, `Manual Adjustment` -> adjustment, `Fund Transaction` -> funding. Unknown types require `typeMappings[rawType]` (one of other_fee/other_income/trade_pnl/commission/adjustment/funding/transfer/ignore); `ignore` rows are skipped (not stored). Unmapped unknown types block commit and appear in `unknownCashTypes`.
  - Dedupe key: `(account_id, external_id = Transaction ID)`.
  - Balance chain: within each account/file, consecutive rows satisfy `prev.Amount + Delta == Amount`; preview reports `balanceChainOk` and warns if false, but does not block import (partial ranges can start at any balance). `startingBalanceCents` = first row Amount − first Delta; `endingBalanceCents` = last Amount.
  - Multi-account Cash History is allowed; each Account has its own resolution (`resolutions[externalId]`) if not already mapped by `account_aliases`.
  - `ignore` cash events are excluded from new counts/sums; skipped rows tracked.
- File recognition errors (wrong/missing columns, unreadable) -> `reportType: null`, errors listed, blocks commit.

### Preview / commit semantics
- Request (`ImportRequest`): files + optional resolutions/performanceAssignments/typeMappings. Preview is stateless against DB. Commit re-parses and validates inside one transaction.
- Existing external IDs (via `account_aliases` provider=tradovate) auto-map unless `resolutions[externalId]` overrides (`existing` / `create` / `skip`).
- `existing` -> that account id. `create` -> a new account is created at commit (firmId, name, sizeCents required; accountTypeId optional; initialSplitBps optional; openedOn default = earliest date in file; status default `funded`), plus alias. In preview use placeholder id `new:<externalId>` and name.
- `skip` -> rows for that account are skipped (counts in skippedCount/skippedRows, no events/trades).
- Performance binding: explicit `performanceAssignments[fileName]` (existing id or `new:<externalId>`) wins. Else if all Cash History files resolve to exactly one target account (existing, `new:<id>`, or existing alias), auto-bind Performance files to it. Otherwise `needsAccount = true`, blocks commit.
- If multiple Performance files need same target, fine. If no Cash History and no assignment -> needsAccount.
- Duplicate handling: events/trades already in DB for the target account are duplicates (skipped). A byte-identical file to a prior **committed** batch => `alreadyImported = true`, warning, 0 new rows. Same hash from a rolled-back batch is allowed (events were removed).
- Commit with zero new rows is blocked (`canCommit=false`, blockingReasons).
- `canCommit=false` if any file has errors, any Cash History external account unresolved, any unknown type unmapped, any Performance file needsAccount, or no new rows. Preview lists `blockingReasons` (Chinese, concise). `errors`/`warnings` include helpful Chinese messages.
- Batch grouping: one `commit_import` call creates one `import_groups` row (groupId) + one `import_batches` row per file. Store raw CSV content for audit. `rollback_import(groupId)` deletes all cash_events/trades created by that group's batches and marks batches/group rolled_back (do not delete accounts created? If accounts created by that group have no aliases belonging to other committed batches, keep accounts — simpler; document if needed). Removed counts returned. Rollback of a group whose rows were partially superseded? Rows are only ever inserted once (duplicate rows never re-inserted), so deleting by batch_id is safe.
- `ImportPreviewResponse.totals` sums only importable new rows (not duplicates/skips/errors). Per-file `summary` values stay per-file (Performance summary net = gross; Cash History summary net = net). **Group totals must not double count**: `grossTradePnlCents`, `commissionCents`, `adjustmentCents`, `otherCents`, `netPnlCents` use Cash History as authoritative for every account covered by a cash_history file in the same request; a Performance file contributes to totals ONLY if its target account is not covered by a cash_history file in the request (e.g. Performance-only import). Example: both samples together => grossTradePnl 258350, commission −20770, adjustment −51055, netPnl 186525. Performance alone => netPnl 258350. `commit_import.netPnlCents` equals `totals.netPnlCents`. Import-history group impact displayed in UI follows the same rule (prefer cash_history summaries; else Performance gross). `newCashEvents`/`newTrades` counts. Performance `summary.matchedTrades/unmatchedTrades/zeroPnlTrades` are computed against Cash History events available in DB + current request.
- `dailyPreview`: per file, per trade date preview rows for UI list (top 14 or all; amount = net P&L for cash history, gross pnl for performance).

### seed_demo
- Only when DB has no firms: create firm "Apex Trader Funding" (default 9000 bps), account type "Funded 50K" (9000 bps), account "Apex 50K" size 5,000,000 cents, status `funded`, openedOn `2026-12-01`, import both embedded sample files (read via `include_str!` from `samples/`), resolution create for `PAAPEX2514430000043`, auto Performance binding. Returns `{ seeded: true, groupId }`. If data exists return `{ seeded: false, message }`.

## 6. UI routes & quick actions

HashRouter routes:
- `#/` 总览 (Dashboard)
- `#/accounts` 账号
- `#/accounts/:id` 账号详情
- `#/cash` 资金流水
- `#/import` 导入 Tradovate
- `#/settings` 设置（机构与账号类型）
- `*` -> redirect `#/`

Quick actions are plain links/query params (so command palette and top bar can trigger them across pages):
- `#/cash?new=cost` opens 记成本 drawer; `#/cash?new=payout` opens 记出金 drawer.
- `#/accounts?new=1` opens 新建账号 drawer; `#/accounts/:id?new=cost|payout|pnl|split` opens matching sheet.
- `#/settings?new=firm` opens 新建机构; `#/import` is the import workspace.
- Pages must consume these params on mount/change, open the sheet, then clear the param via `setSearchParams({}, { replace: true })`.
- `Ctrl/Cmd+K` command palette (foundation shell): navigate + those quick actions.

Empty state (no firms/accounts): dashboard shows onboarding with "新建机构" (`#/settings?new=firm`), "载入示例数据" (`seedDemo`) and "导入 Tradovate" (`#/import`). Never auto-insert fake data.

## 7. Design direction (dark trading terminal)

Binding: **single dark theme**, no light mode, no lavender/violet, no neon glow/glassmorphism/purple gradients, no generic card-soup admin template.

- Surfaces: canvas `#090B0E`; sidebar `#0C0F13`; panels `#0F141A` / raised `#141B23`; hairline borders `rgba(255,255,255,.07)`; avoid heavy shadows.
- Ink: `#EEF2F6` primary, `#A6B0BD` secondary, `#6F7B8A` muted. Accent amber `#E6B45C` (selection, focus, brand), profit emerald `#43D19A`, loss coral `#FF6B6B`, warning amber `#F2B65A`, info blue `#7FB4FF`. Profit/loss also carry sign or icon (never color alone).
- Typography: bundle locally via `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`, `@fontsource-variable/noto-sans-sc` (or static Noto Sans SC if variable package missing). Numbers use Geist Mono with `font-variant-numeric: tabular-nums`; body 13.5–14px; hero numbers 44–56px; micro labels 11px uppercase tracking.
- Radius: 4/8/12px; square-ish fintech feel. Buttons: primary off-white ink-on-dark or amber; secondary tonal; ghost; danger coral. Every interactive control has visible hover, active press, and 2px focus-visible ring (amber/blue). Motion 140–220ms ease-out; respect `prefers-reduced-motion`.
- Shell: 232px left sidebar (brand PropStats + logomark, nav: 总览/账号/资金流水/导入记录, bottom 设置 + local-data indicator "本地账本 · 自动保存"), top bar with page context + quick "记一笔" + `Ctrl K` hint. Collapse sidebar/nav to icon rail < 1120px, mobile drawer < 820px. Content max-width ~1480px, padding 24–32px. Main window 1440×900; verify 1440/1024/768.
- Dashboard hierarchy: first screen answers "落袋多少、现金 ROI 多少、哪个账号在赚钱". Pair pre-split → post-split visibly. No fake insights. Cash ROI = cashNetCents / totalCostsCents, formatted as a signed 1-decimal percent (+50.0%, 0.0%, −100.0%) with no upper clamp; costs ≤ 0 show "—". The former payback-progress metric is removed.
- Charts: custom SVG (no heavy chart lib) with crisp grid, hover crosshair/tooltip, keyboard-accessible summary. P&L bars green/red; cumulative lines thin; avoid gradients under curves except very subtle. Cumulative chart folds runs of ≥10 unchanged days (leading, interior or trailing) into a compact ~2.5-day display band labeled `≈ N 天无变动` with dashed boundary/break slashes, switches the subtitle to `非等距时间轴 · 按当前区间累计`, and reports `已折叠 N 天无变动` in the footer; a `折叠无变动 / 完整时间轴` control restores the exact equal-day axis and resets to folded when the series or date range changes. An all-flat series renders a compact `所选区间该口径无变动` state instead of a full-width zero line. Tooltips, keyboard day-by-day stepping, x-axis ticks and CNY formatting stay exact across folded runs.
- Tables: sticky headers, tabular numbers right-aligned, row hover, status badges, row click where appropriate, empty/loading/error states. Skeleton loading; error with retry.
- Forms: right-side `Sheet` drawers, labels above controls, inline validation in Chinese, money input formatted/parseable, split input as % (store bps), dates `input type=date`, unsaved-close guard optional. Toasts with undo where feasible (status switch, delete cost/payout).
- Destructive actions: `ConfirmDialog` with consequences; never nested confirm hell.
- Accessibility: labels, `aria-label` on icon buttons, focus trap in Sheet/Modal, Escape closes, restore focus, contrast AA, targets ≥36px desktop (≥44px touch/narrow).

### Shared frontend primitives (foundation owns; feature tracks import from `@/components/ui` or relative)
Recommended exports: `Button`, `IconButton`, `Panel`, `Badge`, `StatusBadge` (account status), `Sheet`, `Modal`, `ConfirmDialog`, `Field`, `Input`, `MoneyInput`, `PercentInput`, `DateInput`, `Select`, `Textarea`, `SegmentedControl`, `Tabs`, `EmptyState`, `Skeleton`, `InlineError`, `Spinner`, `PageHeader`, `ToastProvider/useToast`, `Tooltip/InfoHint`, `Logo`. Path alias `@` -> `src`. Keep API documented in `src/components/ui/index.ts` + comments.

`src/lib/query.tsx` (foundation): tiny data-fetch hooks over `api` with cache invalidation (or TanStack Query if installed). Feature tracks use shared hooks/provider. Standardize: `useApiQuery(key, fetcher, deps)` returning `{ data, loading, error, reload, setData }`, and `useApiMutation` / `useInvalidate`. After mutations, invalidate `['bootstrap']`, `['dashboard']`, `['accounts']`, `['account', id]`, `['cash']`, `['imports']` as relevant.

## 8. File ownership (do not cross lanes)

- **Lead**: root scaffold, `docs/SPEC.md`, `src/lib/types.ts`, `src/lib/format.ts`, `src/lib/api.ts`, `src/lib/mock.ts`, `README.md`, final integration/fixes.
- **backend-core**: `src-tauri/**`, `server/**` (or `crates/**`), root `Cargo.toml` (workspace members), backend docs; may add `scripts/dev-api.*`. Do not touch `src/**` or `package.json` (except scripts if essential — coordinate).
- **foundation-shell**: `src/App.tsx`, `src/main.tsx`, `src/index.css`, `src/styles/**`, `src/components/**`, `src/lib/query.tsx`, `src/lib/hooks.ts`, `src/pages/NotFound`? (no, just App), `src/vite-env.d.ts`; may add CSS/font deps only via package.json? Lead owns package.json; foundation sends needed deps in report or asks lead. (Initially lead installs all agreed deps.)
- **dashboard-page**: `src/features/dashboard/**`, `src/pages/DashboardPage.tsx`.
- **accounts-flow**: `src/features/accounts/**`, `src/pages/AccountsPage.tsx`, `src/pages/AccountDetailPage.tsx`.
- **cash-settings**: `src/features/cash/**`, `src/features/settings/**`, `src/pages/CashPage.tsx`, `src/pages/SettingsPage.tsx`.
- **import-wizard**: `src/features/import/**`, `src/pages/ImportPage.tsx`.
- **qa-release**: `tests/**`, `playwright.config.ts`, `scripts/qa/**`, `docs/QA.md`, screenshots under `screenshots/**`; may add `@playwright/test` devDependency (lead pre-installs). Report bugs to owning agent/lead, do not edit feature code except with lead assignment.
- Shared files may only be changed by their owner. If a feature needs a new shared primitive, build a local component first and note it.

## 9. Verification expectations

- Backend: `cargo test` covering parser edge cases (accounting negatives, whitespace types, zero-P&L, midnight trade date, duplicate/overlap imports, idempotent rollback, split rounding incl. negative, split history, status switch, lifetime/date-filter metrics, sample totals 186525 / 167872 / 5186525). HTTP server responds to all commands.
- Frontend: `npm run build` passes; `npm test` for helpers/components.
- E2E (Playwright via `VITE_API_MODE=http` + real server): seed demo or create firm/plan/account/cost/payout, import samples (preview → commit → duplicate re-import adds 0), status switch eval→funded→live→blown, split change, rollback; verify displayed numbers.
- Taste gate: screenshots at 1440×900, 1024×768, 768×1024 (and 390 if layout supports); inspect focus/hover/disabled/empty/loading/error/overflow/contrast; iterate until clean.
- Tauri: `npm run tauri build` produces Windows installer; app opens with dark window and loads UI.
