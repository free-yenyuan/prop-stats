# PropStats QA & Acceptance Plan — Phase 4 Final Results

Owner: **qa-release** track. This file records how to run the QA suite, the Phase 4 final results, coverage of the Oil UI/UX optimization pass (5 lanes) plus the two new features (复制账号, display currency USD⇄CNY), the item-by-item Oil UI/UX checklist, the remaining acceptance matrix, and the Phase 2 finding statuses.

> **Phase 4 status (2026-12-21, final QA pass): Oil UI/UX pass verified; all Phase 2 findings F-01…F-09 still resolved; both new features still verified.**
> - Mock profile `chrome-mock`: **42 passed** (0 failed, 0 skipped, no `test.fail`).
> - Real backend profile `chrome-http`: **5 passed** against a fresh `propstats-server --db :memory: --reset`, including CNY toggle, zero ticks and mark-paid payout.
> - Screenshots: **66 captured** (1440: 23 · 1024: 21 · 768: 22), 0 failed, 0 skipped, 0 placeholders, 0 console/page errors, 0 render-error boundaries, no page-level horizontal overflow, no clipped-element probe hits.
> - Accounting guarantees unchanged: seed demo pre-split `186525` / after-split `167872`; real backend reconciliation in test 5 unchanged (pre 216525 / after 201872 / costs 25000 / cashNet 25000).
> - Backend untouched; 15 `cargo test` pass per lead (not rerun here).

## 1. Files owned by qa-release

| Path | Purpose / test count |
| --- | --- |
| `playwright.config.ts` | Chrome channel, mock profile (Vite 5173) + HTTP profile (Vite 5174 with `--bypass-lock` + backend 8787), projects `chrome-mock` / `chrome-http` split by `@http` grep |
| `tests/helpers.ts` | Boot/wait helpers, mock reset + `mockCall`, UI-first seed, upload via `input[type=file]`, hash navigation, toast dismiss, dialog/panel/select helpers, `openMoreMenu` / `clickMoreAction`, diagnostics collector |
| `tests/smoke.spec.ts` | Brand/shell boot, 5 routes + unknown redirect + SPA hash navigation, no console/page errors (8) |
| `tests/dashboard.spec.ts` | Onboarding → 载入示例数据 → sample totals, chart series switch, cumulative/daily zero ticks + daily extremes, date presets + custom range, unknown-account state (2) |
| `tests/dashboard-phase4.spec.ts` | **New:** single-firm hides 机构表现 + watchlist full-width, multi-firm restores it; 最近动态 capped 4 + 全部 → `#/cash`; trading panel side-by-side 1024 / stacked 768; removed duplicate payback footnote (1) |
| `tests/accounts.spec.ts` | Apex 50K row + 5-state status switching & history; firm/plan → `#/accounts?new=1` → cost/manual P&L/pending→paid payout/split effective-dating, daily rows, split history (2) |
| `tests/accounts-more.spec.ts` | **New:** header 记成本/记出金/记收益 + 更多 menu items, Enter/Space/Arrow/Home/End/Escape/Tab keyboard, focus restore, item actions, quick params `?new=cost\|payout\|pnl\|split`; PnlTab lightweight source tags + no empty 手工收益记录; TradesTab marks only exception rows + footer tally (2) |
| `tests/payout-flows.spec.ts` | **New:** no auto-fill on cash page + account detail (blank net + disabled save, ratio/diff hidden until net filled), 按估算填入 explicit, custom net $880 on $1,000 → 88% / −$20.00, 标记到账 from pending row/detail tab with toast + KPI/API update, paid edit keeps net, focus restore (3) |
| `tests/settings-phase4.spec.ts` | **New:** sync/rules grid `items-start` top-aligned, single local-ledger summary line + 打开总览 + summary updates, empty-state secondary seed button, one amber primary per page (2) |
| `tests/settings-cash.spec.ts` | Firm + plan + inherited/custom accounts, cash ledger costs/refund/firm-level cost/pending/paid payout, neutral summary strip, cash net, edit firm default + explicit sync, split history (1) |
| `tests/import.spec.ts` | Both samples via real file input: create resolution, net +$1,865.25, commit receipt, post-commit clean workspace, duplicate neutral 无新增记录, rollback/re-importable; Performance-only `needsAccount` → manual assignment → estimated days (2) |
| `tests/import-phase4.spec.ts` | **New:** rules disclosure collapsed/`aria-expanded`, in-page 新建机构 without leaving `#/import` (files/preview kept, auto-selected, toast, 88% default split), clean post-commit + 继续导入 reset, neutral duplicate state, real blocker 暂不可提交/还需处理 N 项 + mapping unblocks (2) |
| `tests/shell.spec.ts` | Ctrl+K palette (no `#/` fragments, single Esc hint, no PROPSTATS TERMINAL), quick actions & param clearing, Sheet focus trap, Settings + AccountDetail sheet focus restoration (via 更多 menu), ConfirmDialog, StatusMenu keyboard, Tab focus-visible audit (8) |
| `tests/copy-account.spec.ts` | **New feature:** 复制账号 from list (inherited 90%, blank custom split) and from detail via 更多 menu (custom 72.5% + notes carry; Escape restores focus); Eval + today; compressed description/hints; zero ledger/trades/imports/aliases; originals unchanged (2) |
| `tests/currency.spec.ts` | **New feature:** USD default → CNY at 7.2 across dashboard/accounts/detail/cash + `¥0` zero ticks; neutral summary; USD-backed cost input with CNY preview + ledger stays 60000 USD cents; reload persistence; back to USD; rate 7.25 apply/validation/restore; settings panel order copy/order/full-width preview; topbar group at 1440/1024/768 and compact at 600 without overflow (2) |
| `tests/regression-fixes.spec.ts` | F-01 toast vs Sheet footer at 768; F-04 accounts + daily P&L tables fit at 1024 and card fallback at 768; F-07 condensed KPI cost line single-line + equation; F-08 breadcrumb subtitle responsive; F-09 tonal 记一笔 + single amber primary; Phase 4 detail tabs within first 768 screen (4) |
| `tests/contrast.spec.ts` | **New:** `--ink-3 #909CAC` ≥ 6:1 on surface-1/2, `.micro-label` ≥ 4.5, small ink-3 on detail ≥ 4.5, placeholder solid ink-3 ≥ 4.5, `--ink-4` never readable text (1) |
| `tests/http-backend.spec.ts` | `@http` real-server E2E: settings CRUD, import lifecycle (neutral duplicate, clean post-commit) + API totals, seed_demo numbers + CNY/zero ticks, status switch, costs/payout (no auto-fill mark-paid)/manual/split reconciliation, cleanup (5) |
| `scripts/qa/screenshots.mjs` | Screenshot harness: **66 captures** + `screenshots/report.json` |
| `screenshots/**` | Generated captures (gitignored, local evidence) |

## 2. How to run

### 2.1 Mock profile (default; no backend)

```bash
npx playwright test --project=chrome-mock
# single file:
npx playwright test tests/payout-flows.spec.ts --project=chrome-mock
# HTML report: playwright-report/index.html (failure traces/screenshots in test-results/)
```

- `webServer`: `npm run dev -- --host 127.0.0.1 --port 5173` with `VITE_API_MODE` forced empty; `reuseExistingServer: true`, timeout 120 s; 4 workers.
- `channel: 'chrome'`, headless, viewport 1440×900, locale `zh-CN`, trace on-first-retry, screenshot only-on-failure.
- Each test runs in its own browser context (fresh `localStorage`, so mock state and currency preference start clean). `resetMockState(page)` calls `window.__propstatsMock.reset()` (fallback: Vite-served `/src/lib/mock.ts`), clears `propstats.mock.v1`, reloads. `mockCall(page, command, args)` dispatches dev mock commands directly for arranging/verifying data.

### 2.2 HTTP profile (real backend, serial, single worker)

```bash
# bash / Git Bash / pwsh:
PW_API_MODE=http npx playwright test --project=chrome-http
# Windows cmd.exe (note the && directly after the value):
set PW_API_MODE=http&& npx playwright test --project=chrome-http
```

- Playwright starts `cargo run -p propstats-server -- --port 8787 --db :memory: --reset` (readiness `GET /healthz`, 180 s) unless `PW_SKIP_BACKEND=1`; override with `PW_BACKEND_CMD` / `PW_BACKEND_URL`.
- Vite starts on its own port **5174** with `VITE_API_MODE=http` and `--bypass-lock`; `reuseExistingServer: false` (never collides with a mock dev server on 5173). Override app URL with `PW_BASE_URL`.
- `@http` tests run only in this profile, serially against one fresh `:memory:` DB, cleaning up via the API after each test (order: settings CRUD → import lifecycle → seed_demo (+CNY/zero ticks) → status switch → ledger/split reconciliation). UI requests go through the Vite `/api` proxy; direct API assertions use the same proxy via `request.post('/api/:command')`.

### 2.3 Screenshots

```bash
npm run dev -- --host 127.0.0.1          # terminal 1 (mock mode)
node scripts/qa/screenshots.mjs          # terminal 2
```

- Resets mock → clicks **载入示例数据** through the real UI → reads the account id → adds cost(s) + paid payout + pending payout through the dev mock module so cash/dashboard/detail captures are populated.
- Base routes (each width): `dashboard.png`, `accounts.png` (cards at 768), `account-detail.png` (P&L cards at 768, table at 1024/1440), `cash.png`, `import.png`, `settings.png`.
- Extra states (each width): `cash-sheet-cost.png`, `cash-sheet-payout.png`, **`cash-sheet-payout-paid.png`** (已到账 blank net + disabled save + 按估算填入), `account-detail-split.png`, `account-detail-cash.png`, **`account-detail-more.png`** (更多 menu), `copy-account-sheet.png`, `command-palette.png`, `accounts-status-menu.png`, `settings-sync-sheet.png`, `settings-currency.png` (CNY), `dashboard-cny.png`, `import-preview.png`, `import-receipt.png`, `import-duplicates.png`; plus **`1440/import-rules-expanded.png`**, **`1440/import-new-firm-sheet.png`** (in-page firm creation) and **`768/toast-sheet.png`** (top-center toast + open 新建账号 sheet).
- `screenshots/report.json`: per-capture `h1` / placeholder / `errorBoundary` / `overflowX` / `overflowOffenders` (non-scroller elements past the viewport) / `dialogOpen`, plus `consoleErrors`, `benignConsole`, `pageErrors`, `failedCaptures`, `skipped`.
- Env: `QA_BASE_URL`, `QA_API_MODE=mock|http`, `QA_OUT_DIR`. Full-page captures scroll to top first; sheets/palette/menus are viewport-sized; toasts are dismissed before captures except `toast-sheet.png`.

## 3. Final results (Phase 4)

| Suite | Command | Result |
| --- | --- | --- |
| Mock profile | `npx playwright test --project=chrome-mock` | **42 passed** in ~35 s (8 smoke + 2 dashboard + 1 dashboard-phase4 + 2 accounts + 2 accounts-more + 1 settings-cash + 2 import + 2 import-phase4 + 8 shell + 2 copy-account + 2 currency + 4 regression-fixes + 3 payout-flows + 1 contrast + 2 settings-phase4), 0 failed, 0 skipped |
| Real backend | `set PW_API_MODE=http&& npx playwright test --project=chrome-http` | **5 passed** in ~37 s, fresh `:memory:` DB |
| Screenshots | `node scripts/qa/screenshots.mjs` | **66 captured** (23/21/22), 0 failed, 0 skipped, 0 placeholders, 0 console/page errors, 0 error boundaries, 0 overflow/offender hits |

### 3.1 Phase 4 Oil UI/UX coverage summary

- **Shell/global:** palette fragments/hints/branding cleaned; currency switch group at ≥640 (1440/1024/768) and compact below 640 (asserted at 600); contrast tokens + sampled ratios automated; placeholders solid ink-3; one amber primary per page.
- **Dashboard:** single-firm layout (机构表现 hidden, watchlist full row) / multi-firm restore; 最近动态 4-item cap + 全部 link; trading panel side-by-side at 1024 / stacked 768; daily ticks/extremes and currency-aware `$0`/`¥0` zero ticks; old payback footnote removed.
- **Accounts/detail:** 更多 overflow menu with full keyboard/focus behavior + quick params; compressed 复制账号 sheet; condensed KPI; lightweight source tags/no empty manual panel; exception-only TradesTab; 768 first-screen tabs; no-auto-fill payout flow + 标记到账 with toast/KPI/API reconciliation; focus restoration.
- **Cash:** neutral summary strip (only net signed/colored); signed ledger rows with `data-row-status`; pending 标记到账 in table/cards; payout sheet 申请金额 label, no auto-fill, ratio/diff only after net filled, 按估算填入, paid edit keeps net, focus restore.
- **Import:** collapsed rules disclosure; in-page 新建机构 preserving workspace + auto-select + 88% default split; clean post-commit + 继续导入; neutral duplicate state; real blockers preserved with mapping unblock.
- **Settings:** currency panel order/deduped copy/full-width preview; `items-start` sync/rules grid; single local-ledger summary line; empty-state secondary seed CTA; 打开总览.
- **New features:** 复制账号 (list + 更多 menu detail paths, custom/inherited split, Eval+today, zero ledger, originals untouched); USD⇄CNY (display-only conversion, USD-backed inputs, persistence, rate validation/restore, responsive toggle, currency-aware zero ticks, HTTP parity).

### 3.2 Earlier Phase 3/2 coverage still green

All Phase 2/3 assertions remain in place and pass: onboarding/totals/date presets/chart series; status switching through all five states with history; cost/manual P&L/pending→paid payout/split effective-dating; settings sync-defaults (update non-custom, skip custom); import preview/commit/receipt/duplicate/rollback/re-import + Performance-only needsAccount → manual assignment; HTTP settings CRUD, import lifecycle + API totals (net 186525, 11 days, balance 5186525), status switch, ledger/split reconciliation (API summary pre 30000 / after 34000 / costs 25000 / cashNet 25000; dashboard roll-up 216525 / 201872); F-01/F-02/F-03/F-04/F-05/F-06/F-07/F-08/F-09 all still resolved.

### 3.3 Not automated / manual-only

- Browser-only verification: no Tauri desktop build/installer smoke in this pass.
- Cancelled payout UI flow, cost/payout delete + undo UI, non-continuous balance-chain warning in UI, skip/existing external-account resolution via UI, forced error+retry state, `prefers-reduced-motion`, measured contrast for every page/state (only dashboard micro-labels, detail small muted text, new-account placeholder and tokens are measured automatically), 390 px layout, long-name/large-number stress.
- 复制账号 is covered in the mock profile only; the HTTP profile covers normal account creation (`create_account`) which the copy sheet calls.

## 4. Findings & observations

### 4.1 Phase 2 findings — resolution status

| ID | Finding | Owner (Phase 2) | Status | Evidence |
| --- | --- | --- | --- | --- |
| F-01 | Toast stack covered Sheet footer buttons | foundation-shell | **Resolved** | Toast container `fixed top-[68px] left-1/2 -translate-x-1/2 z-[100]`; `regression-fixes` F-01 test; `screenshots/768/toast-sheet.png` |
| F-02 | StatusMenu never moved keyboard focus into the menu | accounts-flow | **Resolved** | `shell.spec.ts` StatusMenu test (Arrow/Escape/Tab) |
| F-03 | AccountDetail sheets lost focus to `<body>` on close | accounts-flow / foundation-shell | **Resolved** | `shell.spec.ts` (via 更多 menu), `accounts-more.spec.ts`, `payout-flows.spec.ts` cash + detail focus restore |
| F-04 | Wide tables clipped at 1024/768 without scroll affordance | accounts-flow | **Resolved** | `regression-fixes` F-04 tests at 1024/768; screenshots |
| F-05 | Mock kept +$1,865.25 on rolled-back import activity | Lead (mock.ts) | **Resolved** | `import.spec.ts`, `dashboard.spec.ts`, HTTP test 2 |
| F-06 | Duplicate preview showed zeroed reconciliation grid | import-wizard | **Resolved** | Zero-new card explicit `新增行汇总` state; `import.spec.ts`, `import-phase4.spec.ts` |
| F-07 | KPI sub-line wrapped lone "$174.00" | accounts-flow | **Resolved** | `regression-fixes` F-07 asserts single-line rects + condensed KPI equation |
| F-08 | 768 account-detail breadcrumb double-truncated | foundation-shell | **Resolved** | `regression-fixes` F-08 + `768/account-detail.png` |
| F-09 | Competing amber primary actions | foundation-shell / cash-settings | **Resolved** | `regression-fixes` F-09 + `settings-phase4.spec.ts` (exactly one amber primary on seeded/empty settings) |

### 4.2 Phase 4 implementation discrepancies / observations (non-blocking)

- **D-1 Mark-paid sheet title differs by entry point (intended per implementation):** on the cash page a pending payout opened via row `标记到账` keeps title `编辑出金` with description "将这笔待处理出金标记为已到账" and submit `保存修改`; on account detail the same action opens title `标记到账` with submit `标记到账`. Both enforce blank actual net + disabled save until a valid net is entered. Tests assert each actual copy. If a single title is desired, it is a copy-only change in `src/features/cash/PayoutSheet.tsx`.
- **D-2 Duplicate-only vs real blocker copy:** duplicate re-upload is now neutral (`无新增记录`, no `暂不可提交`/`待处理`/`还需处理`, no `阻止提交的原因` list, disabled `确认导入`), while real blockers keep `暂不可提交 · N 项待处理` + `还需处理 N 项才能提交` + list. With an unknown Cash Change Type row added to an already-imported file, the preview reports **2** blockers (unknown type mapping + no importable new records) until the type is mapped; after mapping the new row imports and all blockers clear. Test documents the actual 2-item state.
- **D-3 Currency switch breakpoint:** Phase 4 shows the full `显示货币` group at ≥640 px (including 768) and the compact `切换显示货币，当前 X` button only <640 px (asserted at 600). This intentionally supersedes the Phase 3 note that had the compact control at 768.
- **D-4 Actual net field display:** in the paid payout sheet the empty net input visually shows the money field's `0.00` placeholder while its programmatic value is empty and save is disabled; tests assert `toHaveValue('')` + disabled save.
- **D-5 Focus restore from 更多 menu items:** `MoreActionsMenu` refocuses the `更多` trigger before opening a sheet/dialog, so closing that sheet/dialog returns focus to the `更多` button (not the menu item). Consistent across edit/split/delete/copy; tests assert this.
- **D-6 Settings local ledger:** the old 7 metric tiles are replaced by a single summary line; the `打开总览` shortcut remains in the panel header when data exists and is hidden when empty. Empty-state local-ledger `载入示例数据` is secondary while the top empty-ledger panel keeps the single amber primary.
- **D-7 Phase 3 observations still true:** O-1 rate formatting trims trailing zeros (`7.2`/`7.25`); O-2 cost sheet preview shows `+¥4,320.00` while summary/ledger show outflow `−`; O-4 768 dashboard watchlist uses compact table. The stray root file `0})` was removed earlier by lead.

## 5. Screenshot review summary (Phase 4)

- **Set:** 66 captures in `screenshots/{1440,1024,768}/`; `screenshots/report.json` is clean: 0 console errors, 0 page errors, 0 error boundaries, 0 placeholders, `overflowX: false` and empty `overflowOffenders` on all 66, 0 failed, 0 skipped.
- **Reviewed this pass:** `1440/dashboard.png`, `1024/dashboard.png`, `768/dashboard.png`, `1440/dashboard-cny.png`, `1440/account-detail.png`, `768/account-detail.png`, `1440/account-detail-more.png`, `1440/cash.png`, `768/cash.png`, `1440/cash-sheet-payout-paid.png`, `768/cash-sheet-payout-paid.png`, `1440/import-rules-expanded.png`, `1440/import-new-firm-sheet.png`, `1440/import-preview.png`, `1440/import-receipt.png`, `1440/import-duplicates.png`, `1440/settings.png`, `1440/settings-currency.png`, `768/settings-currency.png`, `1440/copy-account-sheet.png`; plus automated checks/metrics on all captures.
- **Positives confirmed visually:**
  - Dashboard single-firm layout: no 机构表现 panel, watchlist + 最近动态 span the full row; activity shows 4 cards with `全部` link; trading panel is side-by-side at 1024 and stacked at 768; CNY shows `+¥5,227.20 CNY` hero, `¥0` axis zero ticks, and consistent conversion on every figure.
  - Account detail condensed header: primary 记成本/记出金/记收益 + `更多` menu (复制账号/调整分成/编辑资料/删除账号 in a clean popover), hero + 3 KPI cards + info strip all fit cleanly; 768 shows the four header buttons in one row and tabs near the first screen; P&L table/cards and lightweight dot+text source tags read cleanly; no empty 手工收益记录 panel.
  - Cash page neutral summary strip (`$174.00 / $900.00 / $500.00` in neutral ink, only `+$726.00` green), signed ledger amounts (costs coral `−$`, paid actual green `+$`), pending row `标记到账` action; paid payout sheet shows blank net, `$0.00` placeholder, disabled `保存出金`, `按估算填入 $900.00`, estimate card and footer guard; 768 cash cards show the same summary + 标记到账.
  - Import: rules collapsed by default (`展开`) and expanded panel readable; in-page `新建机构` sheet overlays `#/import` without losing the two-file workspace; preview ready state shows 564 new rows/+$1,865.25; receipt is prominent with workspace cleared to 0 files (no pending wording); duplicate state reads `无新增记录` + neutral explanation with disabled confirm and `已导入过` cards.
  - Settings: currency panel reads 币种 → 汇率 → 预览 with full-width preview below; sync/rules panels top-aligned; single local-ledger summary line `1 个机构 · 1 个账号类型 · 1 个账号（活跃 1） · 2 条成本 · 2 条出金 · 1 个导入批次` with `打开总览`; empty-state CTA hierarchy consistent; one amber primary on the page.
  - Copy-account sheet at 1440: compressed description, inherited split hint, Eval + today, clean footer; compact enough to read without visual noise.
- **Taste:** still no violet/neon/glass/purple gradients; one amber primary per page; crisp tonal surfaces + hairline borders; typography, tabular numerals, signed money colors and status badges consistent across 1440/1024/768.

## 6. Acceptance matrix — final status

Legend: **PASS** automated and green; **PASS (API+UI)** asserted at API level and UI; **PASS (MANUAL)** reviewed via screenshots; **PARTIAL** main path automated, edge cases left to backend/manual.

### 6.1 Accounting numbers

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| A1 | Seed demo dashboard | pre-split `186525` ($1,865.25); after-split **`167872`** ($1,678.72) | **PASS (API+UI)** mock + HTTP |
| A2 | Daily rows | 11 trading days; 7 profitable / 4 loss; 12/01 funding-only excluded | **PASS (API+UI)** |
| A3 | 12/02 rollup | 12/03 00:35 + `Date=2026-12-02` rows → 2026-12-02; pre `53302`, after `47972` at 90% | **PASS (API+UI)** |
| A4 | Latest balance | `5186525` ($51,865.25), date 2026-12-21; funding excluded from P&L | **PASS (API+UI)** |
| A5 | Both files | 418 cash events; 146 trades, gross `258350`, 145 matched / 1 unmatched; no double count | **PASS (API+UI)** |
| A6 | No double counting | Ledger (+manual) only inside Cash History coverage; Performance-only days flagged estimated | **PASS (UI)** |
| A7 | Manual P&L | Signed amount in day preSplit, scaled by that day's rate | **PASS (UI + API)** |
| A8 | Breakdown sums | Components add to pre; account + dashboard roll-ups agree | **PASS (UI + API)** (multi-firm breakdown not automated) |

### 6.2 Cash truth & cash flows

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| C1 | Costs | Non-refund add, refund subtracts, never scaled by split | **PASS (UI + API)** |
| C2 | Cost ownership | Account cost in account + global; firm-level cost only in global/firm | **PASS (UI)** (also verified in CNY test: firm-level $600 → global −$600, account 已落袋 $0.00) |
| C3 | Pending payouts | Excluded from paid/cash; counted in pendingOut by requestedOn | **PASS (UI + API)** |
| C4 | Paid payouts | Requires paidOn + netCents; paidOut = net; expected net at paidOn rate; ratio & variance shown | **PASS (UI + API)** |
| C5 | Cancelled payouts | Excluded from all cash metrics | **PARTIAL** (option present; backend-tested; UI flow not automated) |
| C6 | Cash truth | cashNet = paid net − costs; preSplitNet/afterSplitNet subtract costs | **PASS (UI + API)** |
| C7 | Cash flows | Per-date costs / paid net / net rendered | **PASS (UI)** |
| C8 | Date range filter | Inclusive from/to, presets + custom, invalid range alert | **PASS (UI)** (P&L + label; cost/payout date filtering not separately asserted in UI) |
| C9 | Summary strip semantics | Costs/paid-out/pending positive neutral; only cash net signed/colored; currency note kept | **PASS (UI + MANUAL)** (`currency`, `settings-cash`, `payout-flows`, screenshots) |
| C10 | Ledger sign & status | Costs `−` coral, refunds/paid actual `+` emerald; `data-row-status`; pending 标记到账 in table + cards | **PASS (UI + MANUAL)** (`payout-flows`, `settings-cash`, screenshots 1440/768) |

### 6.3 Lifecycle & status

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| S1 | Status switching | Eval → Funded → Live → 已爆仓 → 已关闭 → Funded via table/card/detail control; active count updates | **PASS (UI + API)** |
| S2 | Status history | Initial + each change recorded, newest first, current marked | **PASS (UI + API)** |
| S3 | Closed-on independence | `closedOn` optional & independent | **PARTIAL** (not exercised end-to-end) |
| S4 | Badges | 5 distinct labelled statuses, non-color-only | **PASS (MANUAL)** |
| S5 | Undo/toast | Toast with 撤销 action on status switch | **PARTIAL** (toast + undo button visible; undo click not asserted) |
| S6 | Keyboard status menu | Focus enters menu, Arrow/Escape/Tab work | **PASS (UI)** — F-02 resolved |

### 6.4 Split effective-dating & negative days

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| P1 | Effective-dated change | Row inserted/replaced for date with `account_override`; earlier days unchanged | **PASS (UI + API)** |
| P2 | Negative-day scaling | Negative pre-split scaled by same rate, round half away from zero | **PASS (UI + API)** |
| P3 | Per-day rounding | afterSplit per day; totals sum of days (`167872`) | **PASS (UI + API)** |
| P4 | Source resolution | custom → account_override; plan → account_type; else firm_default; defaults edit doesn't rewrite accounts | **PASS (UI + API)** |
| P5 | Explicit sync defaults | Skips custom, updates non-custom from effective date, returns count | **PASS (UI)** |
| P6 | Split comparison | Pre vs post side-by-side, per-day rate, history table | **PASS (UI)** |

### 6.5 Cost / payout CRUD & quick actions

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| M1 | Create cost | Cost sheet via quick action / detail; categories incl. refund; validation | **PASS (UI)** (USD + CNY modes) |
| M2 | Edit/delete cost | Edit/delete with ConfirmDialog + undo toast | **PARTIAL** (buttons/undo present; edit/delete UI flow not automated) |
| M3 | Paid payout no auto-fill | Switching new/pending payout to 已到账 leaves net blank + disables save; ratio/diff hidden until net entered | **PASS (UI + HTTP)** (`payout-flows`, `settings-cash`, HTTP test 5) |
| M4 | 按估算填入 | Explicit button fills estimate (`$900.00` on $1,000 at 90%), enables save; user can override to `$880` → 88% / −$20.00 | **PASS (UI)** (`payout-flows`) |
| M5 | 标记到账 from pending | Cash row + detail tab open paid state blank-net; save actual net → toast 已标记到账, ledger/summary/KPI/API update; focus restored on close | **PASS (UI + API)** (`payout-flows`) |
| M6 | Paid edit keeps net | Editing paid payout shows saved net; toggling to pending and back to paid clears net + disables save | **PASS (UI)** (`payout-flows`) |
| M7 | Quick-action query params | Cost/payout/account/new/pnl/split params open sheets and are cleared | **PASS (UI)** (`shell`, `accounts-more`) |

### 6.6 Import preview / commit / duplicate / rollback

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| I1 | Empty import page + real file input | Dropzone, history empty state, both CSVs via `input[type=file]` | **PASS (UI)** |
| I2 | Header detection | Performance vs Cash History by header | **PASS (UI)** (wrong-header file not automated) |
| I3 | External account resolution | Create / existing / skip; alias auto-maps after commit | **PASS (UI + API)** (create + existing after commit; skip not automated in UI) |
| I4 | Performance binding | Auto-bind to new cash target; manual assignment when needsAccount | **PASS (UI)** |
| I5 | Unknown cash type mapping | Unmapped unknown type blocks commit with `暂不可提交` + blockers list; mapping unblocks | **PASS (UI)** (`import-phase4.spec.ts`; real blocker list + mapping) |
| I6 | Balance-chain warning | Non-blocking warning | **PARTIAL** (sample shows 余额链连续; non-continuous case backend-tested) |
| I7 | Preview totals & daily preview | Totals over importable rows only; daily preview per file | **PASS (UI + API)** |
| I8 | Commit & receipt | Account created, events/trades written, receipt counts, dashboard updated | **PASS (UI + API)** |
| I9 | Duplicate re-import neutral | `已导入过` cards + zero-new card; top `无新增记录`, commit disabled, neutral explanation, no blocker wording/list | **PASS (UI + HTTP)** (`import.spec`, `import-phase4`, HTTP test 2) |
| I10 | Rollback | Confirm → removed, history 已撤销, dashboard zeroed, account kept, re-importable | **PASS (UI + API)** |
| I11 | Rollback confirm | ConfirmDialog with consequences + cancel | **PASS (UI)** |
| I12 | Rolled-back activity amount | No positive P&L amount on rolled-back import | **PASS (UI)** — F-05 resolved (mock + real backend) |
| I13 | Rules disclosure | Collapsed by default (`导入规则 … 展开`), `aria-expanded` toggles, expanded shows 3 rule headings | **PASS (UI + MANUAL)** |
| I14 | In-page 新建机构 | Dialog opens without leaving `#/import`; files/preview kept; new firm auto-selected in 新建账号; toast; preview re-runs; new account inherits 88% firm default | **PASS (UI + API)** (`import-phase4`) |
| I15 | Post-commit clean workspace | Receipt + 0 files, no preview/blockers/pending wording; `继续导入` clears receipt and returns to clean dropzone | **PASS (UI + MANUAL)** (`import-phase4`, `import.spec`) |

### 6.7 Settings & accounts CRUD

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| T1 | Onboarding empty state | Fresh state onboarding with 新建机构 / 载入示例数据 / 导入 Tradovate | **PASS (UI + API)** |
| T2 | Firm & plan CRUD | Create/edit/delete firm + plan; delete confirmations | **PASS (UI + API)** (duplicate-name validation not automated) |
| T3 | Account create/edit/delete | Create via `#/accounts?new=1` and header button; edit/delete | **PASS (UI)** for create + API cleanup delete; edit/delete UI flow **PARTIAL** |
| T4 | Empty / not-found states | Accounts, cash, import history, unknown account id, dashboard onboarding | **PASS (UI + MANUAL)** |
| T5 | Sheet focus restoration | Trigger refocused after Escape/close for Settings, AccountDetail (cost/payout/split/pnl/copy), ConfirmDialog, cash payout edit + mark-paid | **PASS (UI)** — F-03 resolved |
| T6 | 复制账号 | List + 更多 menu detail entry; inherited/custom split carry; compressed copy; Eval + today; zero ledger/trades/imports/aliases; originals untouched | **PASS (UI + API)** (mock) |
| T7 | 本地账本 summary | Single summary line counts (firms/types/accounts/costs/payouts/imports), no 7 tiles; updates after new records; 打开总览 when seeded; hidden when empty | **PASS (UI + MANUAL)** (`settings-phase4`) |
| T8 | Empty-state CTA hierarchy | Top panel one amber primary (载入示例数据), secondary 新建机构, outline 导入 Tradovate; local card seed secondary; sync disabled with helper | **PASS (UI + MANUAL)** (`settings-phase4`) |
| T9 | Sync/rules alignment | Two-column grid `items-start`, headings top-aligned; right column taller does not stretch left | **PASS (UI)** (`settings-phase4`, screenshots) |

### 6.8 Display currency (new feature B)

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| CU1 | Default USD | USD formatting, group `显示货币` with aria-pressed, no storage override | **PASS (UI)** |
| CU2 | CNY at 7.2 | +¥13,429.80 / +¥12,086.78 / ¥373,429.80 on dashboard, accounts, detail, cash; daily rows converted; cash summary currency note; ledger header 金额 (CNY) | **PASS (UI)** + HTTP |
| CU3 | Inputs stay USD | 记成本 amount input `$ / USD`, raw value not converted (`600`), CNY preview +¥4,320.00, saved ledger `amountCents: 60000`; API/dashboard USD cents unchanged | **PASS (UI + API)** |
| CU4 | Rate 7.25 | Preview before apply, apply, +¥13,523.06 / +¥12,170.72 / ¥376,023.06, cost −¥4,350.00, note 1 USD = 7.25 CNY | **PASS (UI)** |
| CU5 | Validation & restore | 0.1 / abc / empty rejected with Chinese errors and no rate change; 恢复默认 7.2 restores 72000 and resets preview | **PASS (UI)** |
| CU6 | Persistence | `propstats.currency.v1` `{code, cnyRateX10000}` survives reload (CNY 7.2 and after restore) | **PASS (UI)** |
| CU7 | Back to USD | Exact USD values return (+$1,865.25 / +$1,678.72 / $51,865.25 / −$600.00); ledger still USD cents 60000 | **PASS (UI + API)** |
| CU8 | Topbar responsive | Group `显示货币` visible at 1440/1024/768; compact `切换显示货币，当前 X` only <640 (asserted at 600); toggles both ways; no header/doc overflow | **PASS (UI + MANUAL)** |
| CU9 | Settings panel | Order 币种 → 汇率 → 预览; preview full-width below; deduped copy; draft preview text `按输入中的汇率 7.25 预览`; Enter/applied note; apply/restore/validation | **PASS (UI + MANUAL)** |
| CU10 | Zero ticks | Cumulative + daily chart zero ticks render `$0` in USD and `¥0` in CNY (mock + HTTP) | **PASS (UI + HTTP)** |
| CU11 | Non-USD base / live FX / other currencies | Not supported by design (display-only reference conversion) | Out of scope |

### 6.9 Responsive, keyboard, accessibility

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| R1 | 1440×900 | 232 px sidebar, hero + charts above fold | **PASS (MANUAL)** |
| R2 | 1024×768 | 64 px icon rail; accounts table 7 cols fits; daily table fits; trading panel side-by-side; CNY group in topbar fits | **PASS (UI + MANUAL)** |
| R3 | 768×1024 | Drawer trigger; single column; accounts cards; P&L cards; compact top bar fits full currency group ≥640; breadcrumb title-only; detail tabs within first screen; no overflow | **PASS (UI + MANUAL)** |
| R4 | Ctrl+K palette | Opens, filters, arrows, Enter navigates/executes, Escape closes, focus restored; no `#/` fragments, single Esc hint, no PROPSTATS TERMINAL | **PASS (UI)** |
| R5 | Focus-visible | 2 px amber ring on every one of 30 Tab stops | **PASS (UI)** |
| R6 | Overlays & focus | Sheet trap + Escape, focus restore (Settings, AccountDetail sheets/menu items, cash payout, ConfirmDialog); reduced-motion not tested | **PASS (UI)** |
| R7 | Toast placement | Top-center below top bar (z-100), never covers sheet footers, clicks pass through | **PASS (UI + MANUAL)** |
| R8 | Status menu keyboard | Focus enters menu; Arrow/Escape/Tab work | **PASS (UI)** |
| R9 | 更多 menu keyboard | Enter/Space/ArrowDown/ArrowUp/Home/End open/cycle, Escape closes + restores trigger, Tab closes cleanly; menu items open matching sheet/dialog | **PASS (UI)** |
| R10 | Contrast (AA) | `--ink-3 #909CAC` 6.22:1 on surface-2 / 6.64:1 on surface-1; micro-labels ≥4.5; detail small ink-3 ≥4.5; placeholder solid ink-3 ≥4.5; `--ink-4` decorative only | **PASS (automated samples) / PARTIAL** (not every page/state measured) |
| R11 | Touch targets | ≥36 px desktop; 44 px narrow not measured | **PARTIAL** |
| R12 | Loading / error states | Skeletons awaited by harness; InlineError present; empty states asserted | **PARTIAL** (forced error+retry not automated) |
| R13 | Overflow & long content | No page overflow on all 66 captures; no non-scroller overflow offenders; 1024/768 table/card content inside viewport; long-name stress not automated | **PASS (probe) / PARTIAL** |

### 6.10 Charts & tables

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| V1 | Daily P&L chart | SVG bars, axis ticks, zero baseline (`$0`/`¥0`), max-profit/max-loss day extremes (12/03 +$537.80, 12/11 −$490.27), 11 bars | **PASS (UI + MANUAL)** |
| V2 | Chart interaction | Series radios switch summary (USD & CNY shown); cumulative zero tick `$0`/`¥0` and period notes; bars keyboard-focusable | **PASS (UI) / PARTIAL (hover not automated)** |
| V3 | Cumulative & cash flow | Thin line, subtle area, legend/radios, currency-aware axis labels, cash summary strip + ledger | **PASS (UI + MANUAL)** |
| V4 | Tables | Sticky header styling, right-aligned tabular money, row hover, badges; 1024 fits; card fallback 768; TradesTab exception-only markers + load-more | **PASS (UI + MANUAL)** |
| V5 | 复制账号 presentation | List icon button, detail via 更多 menu, compressed description/hints, sheet prefilled config | **PASS (UI + MANUAL)** |

### 6.11 Oil UI/UX checklist — item-by-item status

Legend for this table: **Verified** = automated assertion green (plus screenshot review where noted); **Partially verified** = main behavior verified, some states/edge surfaces not automated; **Not verified** = not exercised. No item in the Phase 4 brief is left entirely unverified.

| ID | Oil UI/UX item | Status | Evidence / notes |
| --- | --- | --- | --- |
| O-01 | Command palette cleanup: no `#/` route fragments, single Esc hint, remove `PROPSTATS TERMINAL` branding | **Verified** | `shell.spec.ts` |
| O-02 | Currency switch responsive: group `显示货币` ≥640 incl. 768; compact `切换显示货币，当前 X` <640 (600) | **Verified** | `currency.spec.ts` (1440/1024/768 group; 600 compact; no overflow) |
| O-03 | Secondary text token `--ink-3` → `#909CAC`; `--ink-4` decorative-only | **Verified** | `contrast.spec.ts` (computed tokens + ink-4 never readable text) |
| O-04 | Micro-labels / small muted text / input placeholders meet contrast ≥4.5:1 | **Partially verified** | `contrast.spec.ts` samples dashboard `.micro-label`, detail small ink-3, new-account placeholder; not exhaustive every page/overlay/state |
| O-05 | One amber primary action per page; top-bar 记一笔 tonal | **Verified** | `regression-fixes` F-09, `settings-phase4` (seeded/empty), screenshots |
| O-06 | Dashboard single firm hides 机构表现 + full-width watchlist; multi-firm restores panel | **Verified** | `dashboard-phase4.spec.ts` (width ratio + API firm create) |
| O-07 | 最近动态 capped at 4 entries + header `全部` link → `#/cash` | **Verified** | `dashboard-phase4.spec.ts` (5 activities in data, 4 rendered, oldest dropped) |
| O-08 | Trading performance panel side-by-side at 1024 (lg), stacked at 768 | **Verified** | `dashboard-phase4.spec.ts` bounding boxes + no overflow |
| O-09 | Daily P&L chart y-axis ticks, zero baseline, max-profit/max-loss day callouts; cumulative zero tick | **Verified** | `dashboard.spec.ts`, `currency.spec.ts`, HTTP test 3 |
| O-10 | Axis zero tick follows display currency (`$0` in USD, `¥0` in CNY) | **Verified** | `currency.spec.ts`, `http-backend.spec.ts` (both daily + cumulative) |
| O-11 | Old duplicate payback footnote removed from dashboard | **Verified** | `dashboard-phase4.spec.ts` (absent text check) |
| O-12 | Cash summary strip: costs/paid-out/pending positive neutral; only cash net signed/colored; currency note kept | **Verified** | `currency.spec.ts`, `settings-cash.spec.ts`, `payout-flows.spec.ts`, screenshots |
| O-13 | Ledger rows signed (costs − coral, refunds/paid actual + emerald), `data-row-status`; pending 标记到账 in table and cards | **Verified** | `payout-flows.spec.ts`, `settings-cash.spec.ts`, screenshots 1440/768 |
| O-14 | Cash payout sheet label `申请金额`; no auto-fill on 已到账 (blank net, disabled save); comparison/ratio hidden until net; `按估算填入 $X`; paid edit keeps net; re-entering 已到账 clears | **Verified** | `payout-flows.spec.ts` (cash), `settings-cash.spec.ts` |
| O-15 | 标记到账 from pending row (cash) → paid state blank net, save `$880` on `$1,000` at 90% → 88% / −$20.00, toast 已标记到账, ledger/summary/API update, focus restore | **Verified** | `payout-flows.spec.ts` tests 1–2 + screenshot `cash-sheet-payout-paid.png` |
| O-16 | Account-detail header primary buttons 记成本/记出金/记收益 + `更多` menu (复制账号/调整分成/编辑资料/删除账号); keyboard Enter/Space/Arrow/Home/End/Escape/Tab; focus restore | **Verified** | `accounts-more.spec.ts`, `shell.spec.ts` |
| O-17 | Quick params `?new=cost\|payout\|pnl\|split` open matching sheet and clear param | **Verified** | `accounts-more.spec.ts` |
| O-18 | 复制账号 compressed description + custom/inherited split hints + toast `（仅复制配置）`; list + detail (更多 menu) paths; Escape restores focus to 更多 trigger | **Verified** | `copy-account.spec.ts`, `accounts-more.spec.ts` |
| O-19 | Account-detail condensed KPI: hero 已落袋净收益 with equation + 3 cards (到账出金（含在途）/总成本/分成后净收益（扣成本）) + info strip 交易天数 / Tradovate 余额; cost line single-line | **Verified** | `regression-fixes.spec.ts` F-07, `payout-flows.spec.ts`, `http-backend.spec.ts`, screenshots |
| O-20 | PnlTab lightweight source tags (dot + text, no bordered pills); empty 手工收益记录 panel not rendered | **Verified** | `accounts-more.spec.ts` (class + dot + heading absence) |
| O-21 | TradesTab marks only exception rows (未匹配 / 零盈亏); matched rows blank; footer tally `已匹配 145 · 未匹配 1` + `合计 · 显示 146 / 146 笔` | **Verified** | `accounts-more.spec.ts` |
| O-22 | Account-detail tabs visible within first 768×1024 screen after KPI condensing (no overflow) | **Verified** | `regression-fixes.spec.ts` F-07/F-08 test |
| O-23 | Account-detail PayoutSheet: 标记到账 title/submit on mark-paid, blank net + disabled save, badge 待填写实际到账, `按估算填入 $450.00`, ratio/diff only after net, toast 已标记到账, paid edit keeps net, focus restore | **Verified** | `payout-flows.spec.ts` test 3, `accounts.spec.ts`, `shell.spec.ts` |
| O-24 | CostsPayoutsTab: pending row 标记到账 button with aria-label; paid row shows 毛额/实际到账/预计到账/相差; no pending marker after mark-paid | **Verified** | `payout-flows.spec.ts`, `account-detail-cash.png` |
| O-25 | Import rules disclosure (`import-rules`) collapsed by default, `aria-expanded` toggles, shows accepted-CSV / Cash-History-authoritative / attribution-and-mapping rules | **Verified** | `import-phase4.spec.ts`, `import-rules-expanded.png` |
| O-26 | In-page 新建机构 sheet stays on `#/import`, preserves files/preview/resolutions, auto-selects new firm in 新建账号, toast + preview re-run, new account inherits 88% default split | **Verified** | `import-phase4.spec.ts` + API assertions, `import-new-firm-sheet.png` |
| O-27 | Post-commit workspace clean (0 files, no preview/drafts, no `暂不可提交`/`还需处理`/`待处理`/`已导入过`), receipt with `继续导入`; 继续导入 returns to clean dropzone | **Verified** | `import-phase4.spec.ts`, `import.spec.ts`, `import-receipt.png` |
| O-28 | Duplicate-only upload neutral: `无新增记录`, `文件内容均已入账，不会重复记账`, confirm disabled, no blockers list, zero-new card copy, history stays | **Verified** | `import-phase4.spec.ts`, `import.spec.ts`, HTTP test 2, `import-duplicates.png` |
| O-29 | Real blockers preserved: `暂不可提交 · N 项待处理`, `还需处理 N 项才能提交`, list `阻止提交的原因`; unknown Cash Change Type mapping unblocks | **Verified** | `import-phase4.spec.ts` test 2 (actual 2-item state in seeded DB before mapping; 0 after) |
| O-30 | Rollback / re-import accounting & activity intact after Phase 4 import changes | **Verified** | `import.spec.ts`, HTTP test 2 |
| O-31 | Settings currency panel order 币种 → 汇率 → 预览, preview full-width below, deduped copy, draft-preview text, Enter/applied note | **Verified** | `currency.spec.ts`, `settings-currency.png` |
| O-32 | Settings sync/rules two-column grid `items-start`, headings top-aligned | **Verified** | `settings-phase4.spec.ts`, `settings.png` |
| O-33 | Local ledger single summary line (firms/types/accounts active/costs/payouts/import batches) replacing old 7 tiles; updates after new records; 打开总览 when seeded | **Verified** | `settings-phase4.spec.ts`, `settings.png` |
| O-34 | Empty-state local-ledger seed button secondary; top empty panel retains one amber primary; sync command disabled with helper | **Verified** | `settings-phase4.spec.ts` |
| O-35 | 复制账号 feature end-to-end (list + detail, split/status/ledger isolation, originals unchanged) | **Verified** | `copy-account.spec.ts` (mock); HTTP create path covered in HTTP test 5 |
| O-36 | Display currency USD⇄CNY feature end-to-end (all pages, USD-backed inputs, rate edit/validate/restore, persistence, responsive toggle, zero ticks, HTTP parity) | **Verified** | `currency.spec.ts`, `http-backend.spec.ts` test 3; manual/live-FX/other currencies out of scope by design |

## 7. Taste / visual checklist — dark trading terminal

Run after every visual change: `npm run dev -- --host 127.0.0.1` + `node scripts/qa/screenshots.mjs`; open `screenshots/report.json` (expect `consoleErrors: []`, `pageErrors: []`, `failedCaptures: []`, `skipped: []`, no `overflowOffenders`), then inspect the images at 100%.

### 7.1 Forbidden looks
- [x] No lavender/violet/purple anywhere in reviewed captures (including CNY toggle, currency panel, copy sheet, import rules/firm sheet).
- [x] No neon glow, glassmorphism, purple/rainbow gradients; crisp tonal surfaces + hairline borders.
- [x] No card-soup admin feel; dashboard structure unchanged (single-firm watchlist full-width).
- [x] Single dark theme; canvas/sidebar/panel/raised tokens consistent.

### 7.2 Typography & hierarchy
- [x] Geist + Geist Mono + Noto Sans SC bundled; clean Chinese rendering.
- [x] Hero cash truth 44–56 px mono, section titles, 11 px micro-labels; body 13.5–14 px.
- [x] One focus per screen; one amber primary per page (F-09 resolved; settings seeded/empty verified).
- [x] Tabular numerals everywhere money/rates appear; +/− signs explicit; `¥` symbol and `−¥` negatives consistent in CNY mode.
- [x] Formatting consistent: `$1,865.25`, `¥13,429.80`, `90%`, `2026.12.21`, `1 USD = 7.2 CNY`.
- [x] F-07 resolved: condensed KPI hero equation with single-line cost grouping.
- [x] F-08 resolved: 768 breadcrumb title-only; 1024+ shows ID.
- [x] Contrast tokens: `--ink-3 #909CAC` / micro-labels / placeholders readable; `--ink-4` decorative only.

### 7.3 Pre/post split pairing & accounting presentation
- [x] Pre-split → post-split paired on dashboard, accounts table/cards, detail KPI and daily table/cards; split % and source shown; trading panel side-by-side at 1024.
- [x] Cash truth visually distinct from P&L; 回本进度 costs vs paid net.
- [x] Costs 100% trader-borne; firm-level marked 机构级; refund copy explains reduction; summary strip neutral, ledger signs explicit.
- [x] Estimated days badge + hint; funding-only excluded.
- [x] Payouts show gross, expected net, actual net, ratio, variance only after net entered; pending/paid/cancelled unambiguous.
- [x] 12/03 00:35 rows roll into 2026-12-02.

### 7.4 Status badges & semantics
- [x] Five statuses distinct and labelled; menu shows descriptions; keyboard works (F-02).
- [x] Palette respected (amber `#E6B45C`, emerald, coral, warning, info); CNY toggle uses accent-soft active state.
- [x] Square-ish radii, no pill-everything, no glow; lightweight source tags are dot + text.

### 7.5 Empty, loading, error, zero states
- [x] Onboarding empty state with three clear actions; settings empty-state hierarchy (one amber primary, secondary seed CTA in local ledger card).
- [x] Page-level empty states (cash, import history incl. neutral duplicate card, manual P&L panel hidden when empty, unknown account, copied account with zero data).
- [x] Loading = skeleton shimmer; error = InlineError with retry (code + backend tests).
- [x] Zero values render `$0.00` / `¥0.00` / `¥0` / `$0` / `—`; no `NaN`/`undefined`/`null` in captures.

### 7.6 Interaction states
- [x] Hover/press/focus across nav, buttons, rows, tabs, palette options, currency toggle, 更多 menu.
- [x] Focus-visible 2 px amber outline on all audited Tab stops; Escape restores focus to trigger (incl. cash payout sheets and 更多 menu items).
- [x] Disabled save/commit states clearly visible (payout net blank, duplicate confirm); destructive actions coral + ConfirmDialog; Escape cancels.
- [x] Sheets from right, labels above controls, inline Chinese validation, Escape closes and restores focus (all sheets).
- [x] Toast top-center below topbar, never covers sheet footers (F-01); toast `已标记到账` verified.
- [x] Palette grouping/key hints intact; currency compact button has clear aria-label and state.

### 7.7 Layout & responsiveness
- [x] 1440: 232 px sidebar, top bar context + currency pill + 记一笔 (tonal).
- [x] 1024: 64 px rail; accounts table 7 columns fits; daily table fits; topbar currency group fits; trading panel side-by-side.
- [x] 768: drawer trigger; accounts cards; P&L cards; full currency group (≥640); title-only breadcrumb; detail tabs first-screen; no horizontal overflow.
- [x] Sheets at 768 usable; footer buttons visible and clickable with a toast present.
- [x] Import in-page firm sheet and rules disclosure keep `#/import` workspace intact.

### 7.8 Charts & tables
- [x] Daily P&L bars: zero baseline, ticks, extremes callouts, green/coral, keyboard aria-labels; CNY conversion applied to bars/labels.
- [x] Cumulative chart: thin line, subtle area, radios, summary header; currency-aware axis labels and zero tick (`$0`/`¥0`).
- [x] Cash flow section present; ledger switches header to 金额 (CNY) in CNY mode; summary strip neutral.
- [x] Tables fit at 1024, cards at 768; totals rows complete (`逐日加总` / `合计 · 显示 N / N 笔`); no clipped headers/cells in captures or tests.

## 8. Remaining risks & honest limitations

- **Display currency is reference-only**: ledger stays USD-only; CNY = USD × manual reference rate (default 7.2, range 0.5–20, up to 4 decimals) with per-field round-half-away-from-zero. No live FX feed, no non-USD base currency, no other currencies. For arbitrary rates/data per-field rounding can differ from converting an aggregate by ±1–2 CNY cents; ledger/API totals stay exact USD cents.
- **Rate formatting / copy observations**: notes show `7.2` / `7.25` (trimmed) rather than fixed 2 decimals (D-7); cost sheet preview sign convention differs from summary/ledger outflow sign (D-7); mark-paid cash sheet title `编辑出金` vs account detail `标记到账` (D-1).
- **Tauri**: not smoke-tested in this pass (browser + Chrome channel only). Currency/mock/real HTTP paths verified in browser; Tauri `invoke` transport uses the same API client but the desktop build/installer was not exercised here.
- **Not covered by automation yet**: cancelled payout UI flow, cost/payout edit-delete-undo UI, non-continuous balance-chain warning in UI, skip/existing external-account resolution via UI, forced error+retry state, `prefers-reduced-motion`, exhaustive contrast measurement across every page/state, 390 px layout, long-name/large-number stress, 复制账号 in HTTP mode (mock-only; backend create path covered by HTTP test 5).
- **Evidence freshness**: screenshots are local (gitignored); regenerate with `node scripts/qa/screenshots.mjs` after any further UI change. Mock tests reuse a dev server on 5173 if present; HTTP tests always own 5174 + 8787 with a fresh in-memory DB.
