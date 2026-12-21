# PropStats QA & Acceptance Plan — Phase 3 Final Results

Owner: **qa-release** track. This file records how to run the QA suite, the Phase 3 final results, resolution status of every Phase 2 finding, coverage of the two new features (复制账号, display currency USD⇄CNY), the remaining acceptance matrix, and the taste/visual checklist for the dark trading terminal look.

> **Phase 3 status (2026-12-21, final QA pass): all Phase 2 findings F-01…F-09 resolved; two new features verified.**
> - Mock profile `chrome-mock`: **31 passed** (no `test.fail` / skipped tests; F-02/F-03 keyboard tests now run green).
> - Real backend profile `chrome-http`: **5 passed** against a fresh `propstats-server --db :memory: --reset`, including CNY toggle on real data.
> - Screenshots: **58 captured** (1440: 19 · 1024: 19 · 768: 20), 0 placeholders, 0 skipped, 0 console/page errors, 0 render-error boundaries, no page-level horizontal overflow, no clipped-element probe hits.
> - Backend unchanged (15 `cargo test` pass per lead; not rerun here). Spot-checked docs/report values against actual UI (`1 USD = 7.2 CNY` rather than fixed `7.20`, see §4 observations).

## 1. Files owned by qa-release

| Path | Purpose |
| --- | --- |
| `playwright.config.ts` | Chrome channel, mock profile (Vite 5173) + HTTP profile (Vite 5174 with `--bypass-lock` + backend 8787), projects `chrome-mock` / `chrome-http` split by `@http` grep |
| `tests/helpers.ts` | Boot/wait helpers, mock reset, UI-first seed, sample CSV upload via `input[type=file]`, hash navigation, toast dismiss, dialog/panel/select helpers, diagnostics collector, expected numbers |
| `tests/smoke.spec.ts` | Brand/shell boot, 5 routes + unknown redirect + SPA hash navigation, no console/page errors (8 tests) |
| `tests/dashboard.spec.ts` | Onboarding → 载入示例数据 → sample totals, chart series switch, date presets + custom range, recent-activity import impact, unknown-account state (2) |
| `tests/accounts.spec.ts` | Apex 50K row + 5-state status switching & history; firm/plan → `#/accounts?new=1` → cost/manual P&L/pending→paid payout/split effective-dating, daily rows, split history (2) |
| `tests/settings-cash.spec.ts` | Firm + plan + inherited/custom accounts, cash ledger costs/refund/firm-level cost/pending/paid payout, cash net, edit firm default + explicit sync, split history (1) |
| `tests/import.spec.ts` | Both samples via real file input: create resolution, net +$1,865.25, commit receipt, duplicate blocked with **新增行汇总** zero-new state, rollback (`已回滚导入`, no positive amount), re-importable; Performance-only `needsAccount` → manual assignment → estimated days (2) |
| `tests/shell.spec.ts` | Ctrl+K palette, quick actions & param clearing, Sheet focus trap, Settings + **AccountDetail sheet focus restoration**, ConfirmDialog, **StatusMenu keyboard focus/Arrow/Escape/Tab**, Tab focus-visible audit (8) |
| `tests/copy-account.spec.ts` | **New:** 复制账号 from list (inherited 90%, blank custom split) and from detail (custom 72.5% + notes carry; Escape restores focus); Eval + today; zero ledger/trades/imports/aliases; initial split/status rows; originals unchanged (2) |
| `tests/currency.spec.ts` | **New:** USD default → CNY at 7.2 across dashboard/accounts/detail/cash; cash summary currency note; USD-backed cost input with CNY preview + ledger stays 60000 USD cents; reload persistence; back to USD; rate 7.25 apply/validation/restore; topbar switch at 1440/1024/768 without overflow (2) |
| `tests/regression-fixes.spec.ts` | **New:** F-01 toast vs Sheet footer at 768; F-04 accounts + daily P&L tables fit at 1024 and card fallback at 768; F-07 KPI cost line single-line; F-08 breadcrumb subtitle responsive; F-09 tonal 记一笔 + single amber primary (4) |
| `tests/http-backend.spec.ts` | `@http` real-server E2E: settings CRUD, import lifecycle + API totals, seed_demo numbers + CNY toggle, status switch, costs/payout/manual/split reconciliation (UI + API), cleanup (5) |
| `scripts/qa/screenshots.mjs` | Screenshot harness: 58 captures + `screenshots/report.json` |
| `screenshots/**` | Generated captures (gitignored, local evidence) |

## 2. How to run

### 2.1 Mock profile (default; no backend)

```bash
npx playwright test --project=chrome-mock
# single file:
npx playwright test tests/currency.spec.ts --project=chrome-mock
# HTML report: playwright-report/index.html (failure traces/screenshots in test-results/)
```

- `webServer`: `npm run dev -- --host 127.0.0.1 --port 5173` with `VITE_API_MODE` forced empty; `reuseExistingServer: true`, timeout 120 s; 4 workers.
- `channel: 'chrome'`, headless, viewport 1440×900, locale `zh-CN`, trace on-first-retry, screenshot only-on-failure.
- Each test runs in its own browser context (fresh `localStorage`, so mock state and currency preference start clean). `resetMockState(page)` calls `window.__propstatsMock.reset()` (fallback: Vite-served `/src/lib/mock.ts`), clears `propstats.mock.v1`, reloads.

### 2.2 HTTP profile (real backend, serial, single worker)

```bash
# bash / Git Bash / pwsh:
PW_API_MODE=http npx playwright test --project=chrome-http
# Windows cmd.exe (note the && directly after the value):
set PW_API_MODE=http&& npx playwright test --project=chrome-http
```

- Playwright starts `cargo run -p propstats-server -- --port 8787 --db :memory: --reset` (readiness `GET /healthz`, 180 s) unless `PW_SKIP_BACKEND=1`; override with `PW_BACKEND_CMD` / `PW_BACKEND_URL`.
- Vite starts on its own port **5174** with `VITE_API_MODE=http` and `--bypass-lock`; `reuseExistingServer: false` (never collides with a mock dev server on 5173). Override app URL with `PW_BASE_URL`.
- `@http` tests run only in this profile, serially against one fresh `:memory:` DB, cleaning up via the API after each test (order: settings CRUD → import lifecycle → seed_demo (+CNY) → status switch → ledger/split reconciliation). UI requests go through the Vite `/api` proxy; direct API assertions use the same proxy via `request.post('/api/:command')`.

### 2.3 Screenshots

```bash
npm run dev -- --host 127.0.0.1          # terminal 1 (mock mode)
node scripts/qa/screenshots.mjs          # terminal 2
```

- Resets mock → clicks **载入示例数据** through the real UI → reads the account id → adds cost(s) + paid payout + pending payout through the dev mock module so cash/dashboard/detail captures are populated.
- Base routes (each width): `dashboard.png`, `accounts.png` (cards at 768), `account-detail.png` (P&L cards at 768, table at 1024/1440), `cash.png`, `import.png`, `settings.png`.
- Extra states (each width): `cash-sheet-cost.png`, `cash-sheet-payout.png`, `account-detail-split.png`, `account-detail-cash.png`, **`copy-account-sheet.png`**, `command-palette.png`, `accounts-status-menu.png`, `settings-sync-sheet.png`, **`settings-currency.png` (CNY)**, **`dashboard-cny.png`**, `import-preview.png`, `import-receipt.png`, `import-duplicates.png`; plus **`768/toast-sheet.png`** (top-center toast + open 新建账号 sheet).
- `screenshots/report.json`: per-capture `h1` / placeholder / `errorBoundary` / `overflowX` / `overflowOffenders` (non-scroller elements past the viewport) / `dialogOpen`, plus `consoleErrors`, `benignConsole`, `pageErrors`, `failedCaptures`, `skipped`.
- Env: `QA_BASE_URL`, `QA_API_MODE=mock|http`, `QA_OUT_DIR`. Full-page captures scroll to top first; sheets/palette/menus are viewport-sized; toasts are dismissed before captures except `toast-sheet.png`.

## 3. Final results (Phase 3)

| Suite | Command | Result |
| --- | --- | --- |
| Mock profile | `npx playwright test --project=chrome-mock` | **31 passed** in ~26 s (8 smoke + 2 dashboard + 2 accounts + 1 settings-cash + 2 import + 8 shell + 2 copy-account + 2 currency + 4 regression-fixes), 0 failed, 0 skipped |
| Real backend | `set PW_API_MODE=http&& npx playwright test --project=chrome-http` | **5 passed** in ~37 s, fresh `:memory:` DB |
| Screenshots | `node scripts/qa/screenshots.mjs` | **58 captured** (19/19/20), 0 failed, 0 skipped, 0 placeholders, 0 console/page errors, 0 error boundaries, 0 overflow/offender hits |

### 3.1 New feature & fix coverage (Phase 3)

| Area | Verified facts |
| --- | --- |
| **复制账号 from list** (`copy-account.spec.ts`) | Accounts list icon button `复制账号 Apex 50K` → dialog **复制账号** with banner "仅复制「Apex 50K」的账号配置…不会复制 Tradovate ID、盈亏、成本、出金、手工收益、导入记录或状态历史" and "新账号默认状态为 Eval、开户日期为今天"; prefilled name **Apex 50K 副本**, firm Apex Trader Funding, plan Funded 50K, size 50000.00, status Eval, openedOn today, custom split **blank** with hint "留空 = 继承账号类型「Funded 50K」：90%", cost blank. "创建副本" → toast 账号已复制 → navigates to new detail (different id). New detail: Eval, 90%（账号类型）, size $50,000.00, opened today, no PAAPEX alias, KPI all $0.00 / 0 交易日 / 余额 —, 暂无收益记录, tabs without 146/imports; split & status tab: 1 split row (today, 90%, 账号类型, 当前) + 1 status entry (Eval, 当前状态). Mock API: aliases [], dailyPnl/costs/payouts/manualPnl/trades/imports [], dailyPnl summary all 0, splitRates `[today, 9000, account_type]`, statusHistory `[eval]`. Original Apex 50K unchanged (Funded, Funded 50K, alias PAAPEX2514430000043, 11 days, 146 trades, 2 imports, +186525/+167872, $51,865.25, split row 2026-12-01 9000 account_type). List then shows both rows (copy Eval 90% $0.00; original unchanged). |
| **复制账号 from detail** (`copy-account.spec.ts`) | Source "Custom Src" created via `#/accounts?new=1` (plan Funded 50K, $75,000, status Funded, opened 2026-12-03, custom split **72.5%**, notes 保留备注). Detail header **复制账号** → sheet prefilled name **Custom Src 副本**, plan, size 75000.00, status Eval, openedOn today, **notes 保留备注**, **custom split 72.5** with hint "将使用自定义 72.5%（单账号自定义）", cost blank. Escape cancels and **restores focus** to the 复制账号 trigger (F-03 for the copy sheet). Reopen → 创建副本 → new detail: Eval, 72.5%（单账号自定义）, notes visible, $75,000.00; API: notes 保留备注, splitRates `[today, 7250, account_override]`, all ledger/trades/imports/aliases empty, statusHistory `[eval]`. Source unchanged (Funded, opened 2026-12-03, 72.5% from 2026-12-03, 保留备注). |
| **Display currency** (`currency.spec.ts` test 1) | Default USD (`html[data-display-currency="USD"]`, no storage key, group `显示货币` with `USD` pressed true / `CNY` false, compact button hidden ≥1024). Click CNY → pressed states flip, storage `{code:"CNY",cnyRateX10000:72000}`. Dashboard: meta "显示 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账", 交易业绩 **+¥13,429.80** and **+¥12,086.78** (no `+$1,865.25`), cash hero `¥0.00`, watchlist `+¥13,429.80 / +¥12,086.78 / ¥373,429.80`, daily row 12/21 `+¥1,449.94 / +¥1,304.93`. Accounts: summary + row show `+¥13,429.80`, `+¥12,086.78`, `¥373,429.80`, split stays `90%`, no `$51,865.25`. Detail: 规模 ¥360,000.00, KPI 已落袋 ¥0.00, +¥13,429.80 → +¥12,086.78, Tradovate 余额 ¥373,429.80; rows 12/02 `+¥3,837.74 / +¥3,453.98 / 90%`; total row `+¥13,429.80 / +¥12,086.78 / −¥3,675.96`. Cash: `cash-summary-currency` = "显示货币 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账". 记成本 sheet: amount input parent text `$USD`, filled value stays `600` (no conversion in input), preview "计入已支付成本 +¥4,320.00", nothing written before save. Save → toast 已记录成本; summary 已支付成本 **−¥4,320.00**, cash-net **−¥4,320.00**; ledger header `金额 (CNY)`, row `−¥4,320.00`; mock `list_cash_ledger` cost `amountCents: 60000`; `get_dashboard` `totalCostsCents: 60000`, `cashNetCents: -60000`. Reload → CNY 7.2 persisted (storage, pressed state, note, `−¥4,320.00`). Switch USD → storage `{code:"USD",cnyRateX10000:72000}`, `−$600.00` in summary/ledger, header `金额 (USD)`, note "显示货币 USD · 账本基准货币", ledger still 60000; dashboard back to `+$1,865.25`, `+$1,678.72`, `$51,865.25`, cash-net `−$600.00` (the $600 cost was recorded firm-level: watchlist Apex 已落袋 stays $0.00, global cash truth −$600.00). |
| **Currency settings & responsive** (`currency.spec.ts` test 2) | 显示货币 panel (`data-testid="currency-panel"`): radio CNY checked; preview "当前显示货币 CNY", "1 USD = 7.2 CNY", `cny-rate-preview` `¥7,200.00`; panel radios toggle USD↔CNY. Rate draft `7.25`: preview immediately `¥7,250.00`, "输入 7.25 待应用", "预览按输入中的汇率 7.25 折算", storage still 72000. 应用汇率 → toast 汇率已应用, storage `{CNY, 72500}`, "按已应用汇率 7.25 折算", 恢复默认 enabled. Dashboard 7.25: "显示 CNY · 1 USD = 7.25 CNY…", **+¥13,523.06**, **+¥12,170.72**, balance **¥376,023.06**. Cost $600 at 7.25 → preview +¥4,350.00, summary **−¥4,350.00**, note "1 USD = 7.25 CNY". Validation: `0.1` → 汇率需在 0.5 到 20 之间; `abc` → 汇率最多保留 4 位小数; empty → 请输入汇率; storage stays 72500. 恢复默认 7.2 → toast 已恢复默认汇率, storage 72000, input `7.2`, preview ¥7,200.00, button disabled; reload persists CNY 72000; dashboard back to +¥13,429.80 / +¥12,086.78. Topbar: 1440 group visible / compact hidden; 1024 group visible / compact hidden; 768 group hidden / compact visible `切换显示货币，当前 CNY`, click → `…当前 USD` and `+$1,865.25 / +$1,678.72`, click again → CNY `+¥13,429.80`; header never scrolls, no topbar control outside viewport, document fits at all three widths. |
| **F-01 toast vs sheet** (`regression-fixes.spec.ts`) | At 768: status switch → toast "状态已切换为 Live" appears; container `position: fixed`, `z-index: 100`, `top: 68px` (below the 56 px top bar), horizontally centered (±4 px). Open 新建账号 sheet while toast visible: toast bottom ≤ footer button top, no rect overlap; footer button clickable while toast visible → validation alert "请填写账号名称" appears, dialog stays open. Screenshot `768/toast-sheet.png`. |
| **F-02 StatusMenu** (`shell.spec.ts`) | Enter on trigger opens menu and focus lands on current option Funded inside `[role="menu"]`; ArrowDown → Live, ArrowUp → Funded; Escape closes without changing status, restores focus to trigger (`当前为 Funded`); mouse reopen + Tab closes the menu instead of leaving it open. |
| **F-03 AccountDetail sheets** (`shell.spec.ts`, `copy-account.spec.ts`) | 记成本 Escape → focus back on trigger; 调整分成 close button → focus back on trigger; 记收益 Escape → focus back on trigger; 复制账号 Escape → focus back on 复制账号 trigger. Settings sheet and ConfirmDialog restoration still pass. |
| **F-04 tables / cards** (`regression-fixes.spec.ts`) | 1024: accounts table fits its wrapper (`scrollWidth ≤ clientWidth`), 7 core columns (账号/机构, 状态, 分成, 已落袋净收益, 分成前 → 分成后, Tradovate 余额/最近动态, 操作) all inside viewport; 规模/直接成本 fold away below 1360 by design. Daily P&L table fits at 1024 with 9 columns incl. 来源/估算; 0 cells outside viewport; totals readable including −$510.55 and 逐日加总. 768: accounts renders `ul[aria-label="账号列表"]` cards (no table) with all metrics (size, Funded, 90%, pre/post, 已落袋, Tradovate balance, copy + status buttons) and no child outside viewport; daily P&L renders 11 stacked cards (分成后 big, 分成前, 分成比例/平仓盈亏/佣金/调整/手工) + totals block (合计 · 11 天, +$1,865.25 → +$1,678.72, 平仓盈亏合计 +$2,583.50, 佣金合计 −$207.70, 调整合计 −$510.55); no table, no overflow. |
| **F-05 mock parity** (`import.spec.ts`, `dashboard.spec.ts`) | Committed import activity title **导入 Tradovate 报表** (+$1,865.25, file list); after rollback **已回滚导入** with no positive amount and no "撤销了一次导入". Real backend HTTP test asserts `已回滚导入` + `amountCents: null`. |
| **F-06 duplicate preview** (`import.spec.ts`) | Re-uploaded/duplicate files render `preview-file-zero-new-Performance.csv` / `…-Cash History.csv` with **新增行汇总**, "该文件没有新增行", "未参与本次核对与写入", "原文件内容与已导入批次相同", source balance for cash; no "已匹配流水" zeroed grid. Screenshot `1440/import-duplicates.png`. |
| **F-07 / F-08 / F-09** (`regression-fixes.spec.ts`) | F-07: "− 总成本 $174.00" span is one line (height ≤ 24 px, 1 client rect) inside the 分成后净收益（扣成本）card, parent text "分成后交易净收益 +$1,678.72 … − 总成本 $174.00". F-08: breadcrumb at 1440 & 1024 shows "账号详情 ID · acc_…"; at 768 exactly "账号 账号详情" (no "ID ·", no `acc_`). F-09: top-bar 记一笔 has `bg-accent-soft` (tonal) not `bg-accent`; on `/cash` exactly one amber primary in content (记出金 `bg-accent`), 记成本 secondary. |
| **HTTP seed + CNY** (`http-backend.spec.ts` test 3) | Real server: detail in CNY shows `+¥13,429.80 → +¥12,086.78` and `Tradovate 余额 ¥373,429.80`, API `get_dashboard` still returns 186525 / 167872 (USD cents); dashboard CNY meta + 交易业绩 +¥13,429.80 / +¥12,086.78 + watchlist ¥373,429.80; switch back USD → +$1,865.25 / +$1,678.72 / $51,865.25; API still 186525 / 167872. |

### 3.2 Earlier Phase 2 coverage still green

All Phase 2 mock & HTTP assertions remain in place and pass: onboarding/totals/date presets/chart series; status switching through all five states with history; cost/manual P&L/pending→paid payout/split effective-dating; settings sync-defaults (update non-custom, skip custom); import preview/commit/receipt/duplicate/rollback/re-import + Performance-only needsAccount → manual assignment; HTTP settings CRUD, import lifecycle + API totals (net 186525, 11 days, balance 5186525), status switch, ledger/split reconciliation (API summary pre 30000 / after 34000 / costs 25000 / cashNet 25000; dashboard roll-up 216525 / 201872).

### 3.3 Not automated / manual-only

- Browser-only verification: no Tauri desktop build/installer smoke in this pass.
- Cancelled payout UI flow, cost/payout delete + undo UI, unknown cash-type mapping and non-continuous balance-chain warning in the UI, skip/existing external-account resolution via UI, forced error+retry state, `prefers-reduced-motion`, measured WCAG contrast ratios, 390 px layout, long-name/large-number stress.
- 复制账号 is covered in the mock profile only; the HTTP profile covers normal account creation (`create_account`) which the copy sheet calls.

## 4. Phase 2 findings — resolution status

| ID | Finding | Owner (Phase 2) | Status | Evidence |
| --- | --- | --- | --- | --- |
| F-01 | Toast stack covered Sheet footer buttons | foundation-shell | **Resolved** | Toast container `fixed top-[68px] left-1/2 -translate-x-1/2 z-[100]`; `regression-fixes` F-01 test; `screenshots/768/toast-sheet.png` |
| F-02 | StatusMenu never moved keyboard focus into the menu (Arrow/Escape/Tab broken) | accounts-flow | **Resolved** | `shell.spec.ts` "StatusMenu moves keyboard focus…" runs green (test.fail removed); supports ArrowDown/Up, Escape close + focus restore, Tab closes |
| F-03 | AccountDetail sheets lost focus to `<body>` on close | accounts-flow / foundation-shell | **Resolved** | Sheets stay mounted with `open={sheet === …}`; `shell.spec.ts` covers 3 sheets, `copy-account.spec.ts` covers the copy sheet (test.fail removed) |
| F-04 | Wide tables clipped at 1024/768 without scroll affordance | accounts-flow | **Resolved** | Accounts table fits at 1024 with 7 core columns + card fallback <1024 (`AccountsCards.tsx`); PnlTab fits at 1024 (9→8 cols below 1280) + `PnlCards` <1024; `regression-fixes` F-04 tests at 1024/768; screenshots `1024/accounts.png`, `1024/account-detail.png`, `768/accounts.png`, `768/account-detail.png` |
| F-05 | Mock kept +$1,865.25 on rolled-back import activity | Lead (mock.ts) | **Resolved** | Mock now mirrors backend: `已回滚导入` + `amountCents: null`, committed title `导入 Tradovate 报表`; asserted in `import.spec.ts` and `dashboard.spec.ts` |
| F-06 | Duplicate preview showed zeroed reconciliation grid | import-wizard | **Resolved** | Zero-new files render `新增行汇总` explicit no-new state + source balances; `import.spec.ts` asserts testids/text; screenshot `1440/import-duplicates.png` |
| F-07 | KPI sub-line wrapped lone "$174.00" | accounts-flow | **Resolved** | Two deliberate `span.block` lines, cost line `whitespace-nowrap`; `regression-fixes` asserts single-line rects |
| F-08 | 768 account-detail breadcrumb double-truncated | foundation-shell | **Resolved** | Subtitle hidden below `lg`; 768 shows "账号 账号详情", 1024+ shows ID; `regression-fixes` test + `768/account-detail.png` |
| F-09 | Competing amber primary actions | foundation-shell / cash-settings | **Resolved** | Top-bar 记一笔 now `variant="tonal"` (`bg-accent-soft`), cash page has exactly one amber primary (记出金); `regression-fixes` test |

### Phase 3 observations (non-blocking, no defects found in new features)

- **O-1 Rate formatting**: CNY notes/previews render the rate via `formatCnyRate` → `7.2` / `7.25` (trailing zeros trimmed), e.g. cash summary note is "显示货币 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账" rather than "7.20". Tests assert the actual trimmed format. If fixed two-decimal display is wanted, it is a copy-helper change only.
- **O-2 Cost preview sign**: in the 记成本 sheet the live preview card reads "计入已支付成本 +¥4,320.00" (positive cost contribution, same convention as the USD build), while the cash summary/ledger show the outflow as "−¥4,320.00". Consistent, but worth knowing when comparing figures.
- **O-3 Stray file (resolved)**: the accidental `0})` file in the repo root was removed by the lead before final commit.
- **O-4 Dashboard watchlist at 768** still uses a compact table (not cards); it fits at 768 in captures/probes, but very long account names would rely on truncation.

## 5. Screenshot review summary (Phase 3)

- **Set:** 58 captures in `screenshots/{1440,1024,768}/`; `screenshots/report.json` is clean: 0 console errors, 0 page errors, 0 error boundaries, 0 placeholders, `overflowX: false` and empty `overflowOffenders` on all 58.
- **Reviewed this pass:** `1440/dashboard-cny.png`, `1024/dashboard-cny.png`, `768/dashboard-cny.png`, `1440/settings-currency.png`, `1440/accounts.png`, `1024/accounts.png`, `768/accounts.png` (cards), `1024/account-detail.png`, `768/account-detail.png` (P&L cards), `1440/copy-account-sheet.png` (via earlier capture flow; 768 version reviewed), `768/copy-account-sheet.png`, `768/toast-sheet.png`, `1440/import-duplicates.png`; plus automated checks on the remaining widths/states.
- **Positives confirmed visually:**
  - CNY mode reads naturally: topbar `$ USD / ¥ CNY` pill (≥1024) with active amber; compact `⇄ ¥ CNY` button at 768; hero `+¥5,227.20 CNY`, 交易业绩 `+¥13,429.80 → +¥12,086.78`, chart axis labels switch to `¥3.6K / ¥7.2K…`, watchlist `¥373,429.80`, 最近动态 amounts in ¥; meta note "显示 CNY · 1 USD = 7.2 CNY · 账本以 USD 记账" is visible under the page title; no mixed `$`/`¥` symbols on converted figures in reviewed captures.
  - Settings 显示货币 panel: CNY badge, segmented USD/CNY radio, live preview `$1,000.00 → ¥7,200.00`, rate editor with 应用汇率 / 恢复默认 7.2 and real-time "当前显示效果" sample; sits cleanly between 计算口径 and 本地账本.
  - 1024 accounts table: 7 columns fully visible, copy icon button in 操作 column, status badge + split + pre/post + balance all readable; no clipped header.
  - 1024/768 account detail: 1024 table shows all 9 columns and full totals row; 768 stacked cards show 分成后 headline, 分成前, 5-field grid and a readable totals block; 768 breadcrumb is title-only ("账号 账号详情").
  - 768 accounts cards: full metrics in 2×2 grid, copy icon + status badge in the card header, no overflow.
  - 复制账号 sheet: info banner explains what is/isn't copied; prefilled fields, blank inherited split with hint, Eval + today, footer 取消 / 创建副本; fits at 768.
  - Toast/sheet at 768: toast at top-center below the bar, clear of the sheet footer (取消 / 创建账号 fully visible and clickable).
  - Duplicate import preview: each file card shows 已导入过 + explicit 新增行汇总 no-new state; top summary 暂不可提交, 确认导入 disabled; receipt/banner styling consistent with the dark terminal.
- **Taste:** still no violet/neon/glass/purple gradients; one amber primary per page (topbar 记一笔 is tonal); typography, tabular numerals, paired pre/post figures and status badges unchanged; contrast/readability of muted micro-labels unchanged from Phase 2 (lowest-contrast text but readable in captures).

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
| M3 | Payout pending → paid | Requires paidOn + net ≤ gross; expected/actual/ratio/diff shown; metrics move only when paid | **PASS (UI + API)** |
| M4 | Edit payout | Edit pending → paid through UI | **PASS (UI)** (delete/cancel not automated) |
| M5 | Quick-action query params | Cost/payout/account/new/pnl/firm params open sheets and are cleared | **PASS (UI)** |
| M6 | Split comparison after records | Rows show gross, expected, actual, ratio, variance | **PASS (UI)** |

### 6.6 Import preview / commit / duplicate / rollback

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| I1 | Empty import page + real file input | Dropzone, history empty state, both CSVs via `input[type=file]` | **PASS (UI)** |
| I2 | Header detection | Performance vs Cash History by header | **PASS (UI)** (wrong-header file not automated) |
| I3 | External account resolution | Create / existing / skip; alias auto-maps after commit | **PASS (UI + API)** (create + existing after commit; skip not automated in UI) |
| I4 | Performance binding | Auto-bind to new cash target; manual assignment when needsAccount | **PASS (UI)** |
| I5 | Unknown cash type mapping | Unmapped unknown type blocks commit; mapping unblocks | **PARTIAL** (backend tests only) |
| I6 | Balance-chain warning | Non-blocking warning | **PARTIAL** (sample shows 余额链连续; non-continuous case backend-tested) |
| I7 | Preview totals & daily preview | Totals over importable rows only; daily preview per file | **PASS (UI + API)** |
| I8 | Commit & receipt | Account created, events/trades written, receipt counts, dashboard updated | **PASS (UI + API)** |
| I9 | Duplicate re-import | `alreadyImported`, 0 new rows, commit blocked, explicit 新增行汇总 no-new state | **PASS (UI)** — F-06 resolved |
| I10 | Rollback | Confirm → removed, history 已撤销, dashboard zeroed, account kept, re-importable | **PASS (UI + API)** |
| I11 | Rollback confirm | ConfirmDialog with consequences + cancel | **PASS (UI)** |
| I12 | Rolled-back activity amount | No positive P&L amount on rolled-back import | **PASS (UI)** — F-05 resolved (mock + real backend) |

### 6.7 Settings & accounts CRUD

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| T1 | Onboarding empty state | Fresh state onboarding with 新建机构 / 载入示例数据 / 导入 Tradovate | **PASS (UI + API)** |
| T2 | Firm & plan CRUD | Create/edit/delete firm + plan; delete confirmations | **PASS (UI + API)** (duplicate-name validation not automated) |
| T3 | Account create/edit/delete | Create via `#/accounts?new=1` and header button; edit/delete | **PASS (UI)** for create + API cleanup delete; edit/delete UI flow **PARTIAL** |
| T4 | Empty / not-found states | Accounts, cash, import history, unknown account id, dashboard onboarding | **PASS (UI + MANUAL)** |
| T5 | Sheet focus restoration | Trigger refocused after Escape/close for Settings, AccountDetail (3 sheets), copy sheet, ConfirmDialog | **PASS (UI)** — F-03 resolved |
| T6 | 复制账号 | List + detail entry points; inherited vs custom split carry; Eval + today; zero ledger/trades/imports/aliases; originals untouched | **PASS (UI + API)** (mock) |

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
| CU8 | Topbar at 1440/1024/768 | Group at ≥1024, compact toggle <1024 with aria-label reflecting state; toggles both ways; no header/doc overflow or controls outside viewport | **PASS (UI + MANUAL)** |
| CU9 | Settings panel | 显示货币 panel with toggle, rate editor, apply/restore, live preview, current-effect sample, invalid-rate errors | **PASS (UI + MANUAL)** |
| CU10 | Non-USD base / live FX / other currencies | Not supported by design (display-only reference conversion) | Out of scope |

### 6.9 Responsive, keyboard, accessibility

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| R1 | 1440×900 | 232 px sidebar, hero + charts above fold | **PASS (MANUAL)** |
| R2 | 1024×768 | 64 px icon rail; accounts table 7 cols fits; daily table fits; CNY group in topbar fits | **PASS (UI + MANUAL)** — F-04 resolved |
| R3 | 768×1024 | Drawer trigger; single column; accounts cards; P&L cards; compact currency toggle; breadcrumb title-only; no overflow | **PASS (UI + MANUAL)** — F-04/F-08 resolved |
| R4 | Ctrl+K palette | Opens, filters, arrows, Enter navigates/executes, Escape closes, focus restored | **PASS (UI)** |
| R5 | Focus-visible | 2 px amber ring on every one of 30 Tab stops | **PASS (UI)** |
| R6 | Overlays & focus | Sheet trap + Escape, focus restore (Settings, AccountDetail, copy sheet, ConfirmDialog); reduced-motion not tested | **PASS (UI)** — F-03 resolved |
| R7 | Toast placement | Top-center below top bar (z-100), never covers sheet footers, clicks pass through | **PASS (UI + MANUAL)** — F-01 resolved |
| R8 | Status menu keyboard | Focus enters menu; Arrow/Escape/Tab work | **PASS (UI)** — F-02 resolved |
| R9 | Contrast (AA) | Reviewed visually; muted micro-labels lowest contrast; no measured ratios | **PARTIAL / MANUAL** |
| R10 | Touch targets | ≥36 px desktop; 44 px narrow (menu/currency touch sizing present) not measured | **PARTIAL** |
| R11 | Loading / error states | Skeletons awaited by harness; InlineError present; empty states asserted | **PARTIAL** (forced error+retry not automated) |
| R12 | Overflow & long content | No page overflow on all 58 captures; no non-scroller overflow offenders; 1024/768 table/card content inside viewport; long-name stress not automated | **PASS (probe) / PARTIAL** |

### 6.10 Charts & tables

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| V1 | Daily P&L chart | SVG bars, zero baseline, date labels, 11 bars | **PASS (UI + MANUAL)** |
| V2 | Chart interaction | Series radios switch summary (USD & CNY shown); bars keyboard-focusable with pre/post aria-labels | **PASS (UI) / PARTIAL (hover not automated)** |
| V3 | Cumulative & cash flow | Thin line, subtle area, legend/radios, CNY axis labels; cash flow section | **PASS (MANUAL)** |
| V4 | Tables | Sticky header styling, right-aligned tabular money, row hover, badges; 1024 fits; card fallback 768 | **PASS (UI + MANUAL)** — F-04 resolved |
| V5 | 复制账号 presentation | Copy icon button in table (1024+), cards (<1024), detail header ghost button; sheet banner + prefilled config | **PASS (UI + MANUAL)** |

## 7. Taste / visual checklist — dark trading terminal

Run after every visual change: `npm run dev -- --host 127.0.0.1` + `node scripts/qa/screenshots.mjs`; open `screenshots/report.json` (expect `consoleErrors: []`, `pageErrors: []`, `failedCaptures: []`, `skipped: []`, no `overflowOffenders`), then inspect the images at 100%.

### 7.1 Forbidden looks
- [x] No lavender/violet/purple anywhere in reviewed captures (including CNY toggle, currency panel, copy sheet).
- [x] No neon glow, glassmorphism, purple/rainbow gradients; crisp tonal surfaces + hairline borders.
- [x] No card-soup admin feel; dashboard structure unchanged.
- [x] Single dark theme; canvas/sidebar/panel/raised tokens consistent.

### 7.2 Typography & hierarchy
- [x] Geist + Geist Mono + Noto Sans SC bundled; clean Chinese rendering.
- [x] Hero cash truth 44–56 px mono, section titles, 11 px micro-labels; body 13.5–14 px.
- [x] One focus per screen; one amber primary per page (F-09 resolved: 记一笔 tonal).
- [x] Tabular numerals everywhere money/rates appear; +/− signs explicit; `¥` symbol and `−¥` negatives consistent in CNY mode.
- [x] Formatting consistent: `$1,865.25`, `¥13,429.80`, `90%`, `2026.12.21`, `1 USD = 7.2 CNY`.
- [x] F-07 resolved: cost line grouped on one line inside the KPI card.
- [x] F-08 resolved: 768 breadcrumb title-only; 1024+ shows ID.

### 7.3 Pre/post split pairing & accounting presentation
- [x] Pre-split → post-split paired on dashboard, accounts table/cards, detail KPI and daily table/cards; split % and source shown.
- [x] Cash truth visually distinct from P&L; 回本进度 costs vs paid net.
- [x] Costs 100% trader-borne; firm-level marked 机构级; refund copy explains reduction.
- [x] Estimated days badge + hint; funding-only excluded.
- [x] Payouts show gross, expected net, actual net, ratio, variance; pending/paid/cancelled unambiguous.
- [x] 12/03 00:35 rows roll into 2026-12-02.

### 7.4 Status badges & semantics
- [x] Five statuses distinct and labelled; menu shows descriptions; keyboard works (F-02).
- [x] Palette respected (amber `#E6B45C`, emerald, coral, warning, info); CNY toggle uses accent-soft active state.
- [x] Square-ish radii, no pill-everything, no glow.

### 7.5 Empty, loading, error, zero states
- [x] Onboarding empty state with three clear actions.
- [x] Page-level empty states (cash, import history incl. no-new duplicate card, manual P&L, unknown account, copied account with zero data).
- [x] Loading = skeleton shimmer; error = InlineError with retry (code + backend tests).
- [x] Zero values render `$0.00` / `¥0.00` / `—`; no `NaN`/`undefined`/`null` in captures.

### 7.6 Interaction states
- [x] Hover/press/focus across nav, buttons, rows, tabs, palette options, currency toggle.
- [x] Focus-visible 2 px amber outline on all audited Tab stops.
- [x] Disabled commit/restore-default states visible; destructive actions coral + ConfirmDialog; Escape cancels.
- [x] Sheets from right, labels above controls, inline Chinese validation, Escape closes and restores focus (all sheets).
- [x] Toast top-center below topbar, never covers sheet footers (F-01).
- [x] Palette grouping/key hints intact; currency compact button has clear aria-label and state.

### 7.7 Layout & responsiveness
- [x] 1440: 232 px sidebar, top bar context + currency pill + 记一笔 (tonal).
- [x] 1024: 64 px rail; accounts table 7 columns fits; daily table fits; topbar currency group fits without squeezing.
- [x] 768: drawer trigger; accounts cards; P&L cards; compact currency toggle; title-only breadcrumb; no horizontal overflow.
- [x] Sheets at 768 usable; footer buttons visible and clickable with a toast present.

### 7.8 Charts & tables
- [x] Daily P&L bars: zero baseline, green/coral, keyboard aria-labels; CNY conversion applied to bar tooltips/labels.
- [x] Cumulative chart: thin line, subtle area, radios, summary header; CNY axis labels (`¥3.6K`, `¥7.2K`…).
- [x] Cash flow section present; ledger switches header to 金额 (CNY) in CNY mode.
- [x] Tables fit at 1024, cards at 768; totals row complete (`逐日加总`); no clipped headers/cells in captures or tests.

## 8. Remaining risks & honest limitations

- **Display currency is reference-only**: ledger remains USD-only; CNY = USD × manual reference rate (default 7.2, range 0.5–20, up to 4 decimals) with per-field round-half-away-from-zero. No live FX feed, no non-USD base currency, no other currencies. In the sample data converted daily rows sum exactly to the converted total (¥12,086.78 at 7.2), but for arbitrary rates/data per-field rounding can differ from converting an aggregate by ±1–2 CNY cents; the ledger/API totals stay exact USD cents.
- **Rate formatting**: notes show `7.2` / `7.25` (trimmed) rather than fixed 2 decimals (observation O-1); tests assert the trimmed format.
- **Tauri**: not smoke-tested in this pass (browser + Chrome channel only). Currency/mock/real HTTP paths verified in browser; Tauri `invoke` transport uses the same API client but the desktop build/installer was not exercised here.
- **Not covered by automation yet**: cancelled payout flow, cost/payout edit-delete-undo UI, unknown cash-type mapping and non-continuous balance chain in UI, skip/existing resolutions via UI, forced error+retry state, `prefers-reduced-motion`, measured WCAG contrast ratios, 390 px layout, long-name/large-number stress, 复制账号 in HTTP mode (mock-only; backend create path covered by HTTP test 5).
- **Minor open observations**: O-1 rate decimals, O-2 cost preview sign convention, O-4 768 dashboard watchlist uses compact table (O-3 stray file removed).
- **Evidence freshness**: screenshots are local (gitignored); regenerate with `node scripts/qa/screenshots.mjs` after any further UI change. Mock tests reuse a dev server on 5173 if present; HTTP tests always own 5174 + 8787 with a fresh in-memory DB.
