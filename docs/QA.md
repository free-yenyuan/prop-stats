# PropStats QA & Acceptance Plan — Phase 6 Final Results

Owner: **qa-release** track. This file records how to run QA, Phase 6 final results (cumulative chart idle-run folding), Phase 5 results (auto FX + cash ROI + Trading Desk Cockpit), Phase 4 Oil UI/UX and Phase 3/2 coverage, the acceptance matrix, and honest risks/limitations.

> **Phase 6 status (2026-12-22, final QA pass after chart idle-run folding): cumulative-chart folding verified; Phase 5 features still green.**
> - Mock profile `chrome-mock`: **56 passed** (0 failed, 0 skipped, no `test.fail`): 51 prior + 5 new `chart-folding` tests; `dashboard.spec` updated for continuous/flat chart states and no fold controls on seed ranges.
> - Real backend profile `chrome-http`: **5 passed** against a fresh `propstats-server --db :memory: --reset` (API numbers unchanged: seed 186525 / 167872; test 5 roll-up 216525 / 201872 / costs 25000 / cashNet 25000 / ROI +100.0%).
> - Vitest full: **30 passed / 5 files** (23 prior + 7 new pure-function folding tests in `src/features/dashboard/dashboard-utils.test.ts`); `npm run build` (`tsc --noEmit && vite build`) passed. One stale unit assertion in `src/components/ui/primitives.test.tsx` (expected old expanded sidebar text) was updated to accept the collapsed local-ledger status chip; no product code changed.
> - Screenshots: **86 captured** (1440: 33 · 1024: 26 · 768: 27), 0 failed, 0 skipped, 0 placeholders, 0 console/page errors, 0 render-error boundaries, no page-level horizontal overflow, no clipped-element probe hits.
> - `VITE_FX_AUTO=0` remains forced in both Playwright profiles; deterministic default 7.2 and route-stubbed FX flows unchanged. Backend untouched. No product bugs found in folding; observations in D-14.

## 1. Files owned by qa-release

| Path | Purpose / test count |
| --- | --- |
| `playwright.config.ts` | Chrome channel; mock profile starts its own Vite on 5173 (`strictPort`, `reuseExistingServer: false`) with `VITE_API_MODE=''` and `VITE_FX_AUTO='0'`; HTTP profile starts its own Vite on 5174 (`--bypass-lock`) + backend 8787, also with `VITE_FX_AUTO='0'`; `@http` grep split |
| `tests/helpers.ts` | Boot/wait helpers, mock reset + `mockCall`, UI-first seed, upload via `input[type=file]`, hash navigation, toast dismiss, dialog/panel/select helpers, `openMoreMenu` / `clickMoreAction`, diagnostics collector, expected numbers |
| `tests/smoke.spec.ts` | Brand/shell boot, 5 routes + unknown redirect + SPA hash navigation, no console/page errors (8) |
| `tests/dashboard.spec.ts` | **Phase 5/6:** onboarding → seed → Trading Desk Cockpit header, unified hero/cash equation/ROI/P&L ladder (cost-net lines hidden at costs=0), chart series switch + colored legend dots + neutral main value + `$0` tick, **continuous state/no fold controls on weekend gaps, compact all-flat cash state**, Daily P&L Tape 8-row fixed viewport/expand-scroll/aria breakdown/zero-axis bars, date presets + custom validation, recent activity, unknown-account not-found (2) |
| `tests/dashboard-phase4.spec.ts` | **Phase 5 rewrite (cockpit layout):** hero with cash flows (+$726 / ROI +417.2% / cost-net lines), default 现金累计 curve, chart+Tape and accounts+activity side-by-side at 1440/1024 (bottom-aligned cards, 8-row Tape 336px viewport), stacked at 768, no overflow, headers/subtitles not clipped at 1024/768, CNY hero net/ROI single-line at 768/1024/1440; single vs multi-firm strip (ROI, neutral ink dot, unified 分成前 → 分成后), activity cap 4 + 全部 → `#/cash` (2) |
| `tests/chart-folding.spec.ts` | **Phase 6 new (5):** 83-day scenario (77 leading idle + 6 active to +$2,978.04, custom range 2026.10.01–12.22 via mock-created account + manual P&L) default folded band/label/footer/subtitle/aria/fold controls, active span dominates, fold-safe x ticks, hover + keyboard Home/End/Arrow targets & folded-run tooltip, full timeline equal 83-day spacing, toggle back, series/range reset; seed continuous + flat cash state; 9-day gap continuous vs 10-day fold threshold; responsive 1440/1024/768 USD + CNY no overflow/ticks/labels clipped-overlap and toggle stability; 3-band multi-segment labels non-overlapping |
| `src/features/dashboard/dashboard-utils.test.ts` | **Phase 6 new Vitest (7):** threshold 9 vs 10, leading/middle/trailing runs, 9-day middle gap, empty/single/two-point/all-flat/83-day layouts, custom `minIdleDays`/`foldedWidthDays`, `nearestChartIndexForUnit` (fold midpoint/tie/clamp/NaN), `computeFoldedXTickIndices` folded interior exclusion + gap + expanded ticks |
| `tests/currency.spec.ts` | **Phase 5 expanded (6):** default USD → CNY 7.2 across dashboard/accounts/detail/cash + `¥0` zero tick + neutral summary + USD-backed cost input + persistence + back to USD; settings panel auto/manual badges, default hint, 7.25 manual apply/Enter/validation, draft preview/persistence, topbar 1440/1024/768/600; route-stubbed auto FX primary success (6.708389 → 67084 / 6.7084; dashboard ¥12,512.84 / ¥11,261.53 / balance ¥347,932.84; $100 cost → +¥670.84; source notes; once-per-day fresh skip; dirty draft preserved); primary failure → jsDelivr fallback (6.7123) → ECB·Frankfurter third fallback (6.7); all-provider failure (keeps 7.2/default, gentle error, rateFetchedOn today + no auto retry, source/error notes); manual override pause + restore auto success/failure (failure keeps 7.25, switches auto + warning) |
| `tests/roi.spec.ts` | **New (4):** static src scan + rendered routes contain no `回本`; header subtitle/command palette mention 现金 ROI; dashboard ROI states — / 0.0% / +300.0% emerald + firm strip +300.0% / — / −40.0% coral; account detail KPI ROI — / −100.0% / 0.0% / +50.0% / −25.0% / +113.9% unclamped with colors, captions and aria labels |
| `tests/import.spec.ts` | Both samples via real file input: preview create, commit receipt, clean post-commit workspace, duplicate neutral 无新增记录, rollback/re-import, Dashboard numbers; Performance-only needsAccount → manual assignment → estimated days + **Tape estimated markers/hints** (2) |
| `tests/import-phase4.spec.ts` | Rules disclosure `import-rules`, in-page 新建机构 (files/preview kept, auto-select, 88% split), clean post-commit + 继续导入, neutral duplicates, real blocker `暂不可提交/还需处理 N 项` + mapping unblocks; dashboard import reflects Atlas 50K (2) |
| `tests/payout-flows.spec.ts` | No auto-fill new/pending→paid on cash + detail, 按估算填入, custom net $880 on $1,000 → 88% / −$20.00, 标记到账 toast + KPI/API update, paid edit keeps net, focus restore (3) |
| `tests/accounts.spec.ts` | Apex status switching/history; firm/plan → account → cost/manual P&L/pending→paid payout/split effective-dating (2) |
| `tests/accounts-more.spec.ts` | 更多 overflow menu keyboard/focus/items, quick params, PnlTab lightweight source tags/no empty manual panel, TradesTab exception-only markers (2) |
| `tests/copy-account.spec.ts` | 复制账号 from list + detail (inherited/custom split, Eval+today, compressed copy, zero ledger, Escape focus restore, originals untouched) (2) |
| `tests/shell.spec.ts` | Palette cleanup/keyboard/focus, quick actions, sheet focus trap/restore, ConfirmDialog, StatusMenu keyboard, Tab focus-visible audit; foundation 1024 local-ledger chip + search placeholder remain stable (8) |
| `tests/regression-fixes.spec.ts` | F-01 toast vs sheet footer; F-04 accounts/daily tables at 1024 + cards at 768; F-07/F-08/F-09 condensed KPI (ROI replaces old payback block), breadcrumb, 768 first-screen tabs, one amber primary (4) |
| `tests/settings-phase4.spec.ts` | Settings `items-start` sync/rules grid, single local-ledger summary line, 打开总览, one amber primary, empty-state CTA hierarchy; back-to-dashboard heading `交易台总览` (2) |
| `tests/settings-cash.spec.ts` | Firm/plan/cost/refund/payout/cash net/sync defaults/split history (1) |
| `tests/contrast.spec.ts` | `--ink-3 #909CAC` ≥6:1, micro-labels ≥4.5, detail small ink-3 ≥4.5, solid ink-3 placeholders, `--ink-4` never readable text (1) |
| `tests/http-backend.spec.ts` | `@http` real-server E2E: settings CRUD; import lifecycle + API totals; seed_demo numbers + CNY toggle/zero tick/ROI —; status switch; costs/payout (no auto-fill mark-paid)/manual/split + ROI +100.0% reconciliation; cleanup (5) |
| `scripts/qa/screenshots.mjs` | Screenshot harness: **86 captures** + `screenshots/report.json`; FX route stubs for auto/manual/error states; ROI none / multi-firm +300% states; **Phase 6 fold states** (idle folded/full/CNY/flat/multi at 1440/1024/768) |
| `src/components/ui/primitives.test.tsx` | Stale AppShell assertion only: accepts collapsed `role="status"` local-ledger chip (`本地账本 · 自动保存`) or expanded label; no product code touched |
| `screenshots/**` | Generated captures (gitignored, local evidence) |

## 2. How to run

### 2.1 Mock profile (default; no backend, no live FX)

```bash
npx playwright test --project=chrome-mock
# single file:
npx playwright test tests/currency.spec.ts --project=chrome-mock
# HTML report: playwright-report/index.html (failure traces/screenshots in test-results/)
```

- Playwright starts its own Vite dev server on `127.0.0.1:5173` with `--strictPort`; `reuseExistingServer: false`; env forces `VITE_API_MODE=''` and `VITE_FX_AUTO='0'`.
- 4 workers; each test has a fresh browser context (clean `localStorage`). `resetMockState` clears `propstats.mock.v1`.
- Because `VITE_FX_AUTO=0`, `App.tsx`'s mount/hourly/focus `ensureDailyFxRate()` never performs a background fetch in tests. Currency tests that need network behavior install `page.route` stubs for ExchangeRate-API, jsDelivr currency-api and Frankfurter, then click `立即更新` / `恢复自动汇率` / `应用汇率`.
- FX fallback/failure stubs return HTTP 200 with invalid payloads (so Chrome logs no network console errors); HTTP-error/timeout branches are covered by the Vitest unit tests (30 total, 5 files).

### 2.2 HTTP profile (real backend, serial, single worker)

```bash
# bash / Git Bash / pwsh:
PW_API_MODE=http npx playwright test --project=chrome-http
# Windows cmd.exe (note the && directly after the value):
set PW_API_MODE=http&& npx playwright test --project=chrome-http
```

- Starts `cargo run -p propstats-server -- --port 8787 --db :memory: --reset` (fresh DB) unless `PW_SKIP_BACKEND=1`.
- Starts its own Vite on port **5174** (`--bypass-lock`, `VITE_API_MODE=http`, `VITE_FX_AUTO=0`); `reuseExistingServer: false`.
- `@http` tests run serially against the fresh in-memory DB, cleaning up via API after each test (order: settings CRUD → import lifecycle → seed_demo + CNY/zero-tick/ROI → status switch → ledger/split/ROI reconciliation). Direct API assertions go through the Vite `/api` proxy.

### 2.3 Screenshots

```bash
# terminal 1 (mock mode; deterministic default before UI-triggered stubs):
set VITE_FX_AUTO=0&& npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
# terminal 2:
node scripts/qa/screenshots.mjs
```

- Starts from the mock UI (`载入示例数据`), adds demo cost/payout activity for populated cash/dashboard/detail captures, then cycles 1440/1024/768.
- Base routes (each width): `dashboard.png`, `accounts.png`, `account-detail.png`, `cash.png`, `import.png`, `settings.png`.
- Extra states (each width): `cash-sheet-cost.png`, `cash-sheet-payout.png`, `cash-sheet-payout-paid.png`, `account-detail-split.png`, `account-detail-cash.png`, `account-detail-more.png`, `copy-account-sheet.png`, `command-palette.png`, `accounts-status-menu.png`, `settings-sync-sheet.png`, **`settings-currency.png` (auto FX 6.7084)**, **`dashboard-cny.png` (auto FX 6.7084)**, `import-preview.png`, `import-receipt.png` (clean workspace), `import-duplicates.png` (neutral).
- Extra 1440 states: **`settings-fx-manual.png`** (7.25 paused auto), **`dashboard-cny-manual.png`**, **`settings-fx-error.png`** (restore failure warning), **`import-rules-expanded.png`**, **`import-new-firm-sheet.png`**, **`dashboard-roi-none.png`** (ROI —, hidden cost-net lines), **`dashboard-multi-firm-roi.png`** (ROI +300.0% + 2-firm strip); plus 768 `toast-sheet.png` (F-01).
- Phase 6 fold states (each width 1440/1024/768): **`dashboard-fold-idle.png`** (83 days, 77 leading idle folded, 6 active rising to +$2,978.04), **`dashboard-fold-idle-cny.png`** (same in CNY +¥21,441.89), **`dashboard-fold-idle-full.png`** (完整时间轴, 83 equal days), **`dashboard-fold-flat.png`** (全持平 cash series compact state), **`dashboard-fold-multi.png`** (3 bands: 14/35/32 idle days, +$350.00).
- `screenshots/report.json`: per-capture `h1` / placeholder / `errorBoundary` / `overflowX` / `overflowOffenders` / `dialogOpen`, plus `consoleErrors`, `benignConsole`, `pageErrors`, `failedCaptures`, `skipped`.
- Env: `QA_BASE_URL`, `QA_API_MODE=mock|http`, `QA_OUT_DIR`.

## 3. Final results (Phase 6, including Phase 5)

| Suite | Command | Result |
| --- | --- | --- |
| Mock profile | `npx playwright test --project=chrome-mock` | **56 passed** in ~58 s (8 smoke + 2 dashboard + 2 dashboard-phase4 + 2 accounts + 2 accounts-more + 1 settings-cash + 2 import + 2 import-phase4 + 8 shell + 2 copy-account + 6 currency + 4 regression-fixes + 3 payout-flows + 1 contrast + 2 settings-phase4 + 4 roi + 5 chart-folding = 56), 0 failed, 0 skipped |
| Real backend | `set PW_API_MODE=http&& npx playwright test --project=chrome-http` | **5 passed** in ~36 s, fresh `:memory:` DB |
| Vitest | `npx vitest run` | **30 passed / 5 files** in ~2.4 s (existing 23 + 7 folding pure-function tests) |
| Build | `npm run build` | **Passed** (`tsc --noEmit && vite build`; built in ~0.5s; chunk-size warning only) |
| Screenshots | `node scripts/qa/screenshots.mjs` | **86 captured** (33/26/27), 0 failed, 0 skipped, 0 placeholders, 0 console/page errors, 0 error boundaries, 0 overflow/offender hits |

### 3.1 Phase 6 coverage summary — cumulative chart idle-run folding

- **Threshold & layout rules:** contiguous idle days (`delta === 0` or value unchanged) with length **≥ 10** are folded; 9-day gaps stay expanded. Each fold band occupies **2.5 display-day units**, active days 1 unit; leading, middle and trailing runs supported independently. Y axis, 期末累计, 区间高点/低点 always use full real values. All-flat series use a compact state (`data-chart-state="flat"`), not folding.
- **83-day reproduction (`tests/chart-folding.spec.ts` test 1):** seeded via isolated mock state (firm 100% split + funded account + 6 manual P&L entries Dec 17–22 summing to 297804 cents) and custom range 2026-10-01–2026-12-22 → 83 natural days, 77 leading idle days, 6 active days. Default state `folded`; `chart-fold-band` has `data-fold-start="2026-10-01"`, `data-fold-end="2026-12-16"`, `data-fold-days="77"`; label `≈ 77 天无变动`; subtitle `非等距时间轴 · 按当前区间累计`; footer `83 个自然日 · 已折叠 77 天无变动`; aria-label includes `共 83 个自然日`, `已折叠 77 天无变动（1 段）`, `横轴为压缩后的时间轴`; high +$2,978.04 / low $0.00; dashed boundary + break slash lines present; fold controls group `时间轴折叠` with `折叠无变动` (`aria-pressed=true`) and `完整时间轴` (`aria-pressed=false`).
- **Geometry sanity:** parsed 83-point line path; leading folded band width is ~29% of axis (between 18–40%), active segment (last 5 unit-steps) >50% of axis and >1.6× fold band width; first step inside fold is >10× smaller than active-day step. Active 6 days are only 6/83 (7.2%) of calendar days but dominate the chart.
- **Hover & keyboard:** pointer hover on fold band shows tooltip `折叠段 10/01–12/16 · ≈ 77 天无变动` with `$0.00` and `无变动`; hover on active tail shows `2026年12月22日` / `+$2,978.04` and no fold note. Focus starts on last day; `Home` jumps to day 0 with fold tooltip + live announcement `位于折叠段 2026.10.01 至 2026.12.16，共 77 天无变动`; `ArrowRight` → day 2; `End` → 12/22 active; `ArrowLeft` → 12/21 `+$2,428.04` / `+$558.04`; `Escape` clears.
- **Full timeline toggle:** `完整时间轴` → `data-chart-state="full"`, bands/labels removed, subtitle `连续日历轴 · 按当前区间累计`, footer `83 个自然日 · 未折叠`, aria includes `完整时间轴未折叠`, full path has 83 points with equal x spacing (max-min gap < 0.06px), fold buttons swap `aria-pressed`; `折叠无变动` restores folded state. Switching series (`分成前`/`分成后`) while full resets to folded; changing custom range start (2026-10-02) also resets to folded with `82 个自然日 · 已折叠 76 天无变动` and band `2026-10-02`/`76` days.
- **Flat & short gaps:** seed 20-day chart max idle gap <10 → `data-chart-state="continuous"`, subtitle continuous, footer `20 个自然日` (no 已折叠/未折叠), no fold controls/bands, `$0` axis tick present. Choosing 现金累计 on seed → `flat`: compact message `所选区间该口径无变动` + `「现金累计」全区间累计均保持不变。`, header `$0.00` + `累计持平`, footer `虚线：零值基准`, no axis/x ticks, no fold controls; switching back post restores chart. Explicit 9-day leading gap (2026-12-08..12-22) → continuous, no controls, 15 equal days; extending start to 2026-12-07 (10 idle days) → folded band 10 days, label `≈ 10 天无变动`, footer `16 个自然日 · 已折叠 10 天无变动`.
- **Multi-segment & responsive:** scenario with active Oct 15 / Nov 20 in 83-day range produces 3 bands: `2026-10-01–10-14` (14 days), `2026-10-16–11-19` (35 days), `2026-11-21–12-22` (32 days), footer `83 个自然日 · 已折叠 81 天无变动`, aria `（3 段）`, 4 dashed boundaries, labels `≈ 14 / 35 / 32 天无变动` non-overlapping and inside chart/panel at 1440/1024/768. Long scenario at 1440/1024/768 has no page overflow, ticks don't overlap and stay inside chart, fold labels/bands/controls inside chart/panel; CNY mode at all 3 widths shows `+¥21,441.89`, `¥0` zero tick, folded label/footer intact; toggling full/folded in CNY keeps layout clean and labels/ticks non-overlapping.
- **Pure functions (`dashboard-utils.test.ts`, 7 tests):** threshold 9 vs 10; leading/middle/trailing multi-runs widths/total units + `foldIdle:false` foldableRuns retained; no fold for 9-day middle gap; empty/single/two-point/all-flat/83-day layouts; custom `minIdleDays`/`foldedWidthDays`; nearest unit mapping (ties, NaN/Infinity, clamp, fold midpoint index 38); folded x tick selection excludes folded interiors, includes first/last with min gap, expanded layout ticks interior days.
- **No product bugs found** during folding verification; `回本` still absent from src and UI (ROI tests still green).

### 3.2 Phase 5 coverage summary

- **Auto FX (key-less, 3 providers, deterministic test env):**
  - Provider order ExchangeRate-API → Currency API · jsDelivr → ECB · Frankfurter; rates stored as `cnyRateX10000`; primary payload `CNY: 6.708389` → `67084` → displayed `1 USD = 6.7084 CNY` (trailing zeros trimmed; `7.2` / `7.25` / `6.7`).
  - Settings panel states: auto badge `自动更新 · 每日一次`, manual badge `手动汇率 · 已暂停自动更新`, default hint, `fx-current-rate`, `fx-source-label`, `fx-fetched-at`, `fx-rate-error`; buttons `立即更新` / `应用汇率` / `恢复自动汇率`; old `恢复默认 7.2` removed.
  - Success/fallback/failure: primary success toast `汇率已更新为 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）`; primary invalid → jsDelivr `1 USD = 6.7123 CNY（Currency API · jsDelivr · 2026-12-20）` without error block; primary + jsDelivr invalid → Frankfurter `1 USD = 6.7 CNY（ECB · Frankfurter · 2026-12-19）`; all three invalid → keeps last/default 7.2, shows gentle inline error + `尚未成功获取，当前为默认备用汇率 7.2，可点击「立即更新」重试。`, stores `rateFetchedOn` today and `rateError`, blocks non-forced retry (`refreshDailyFxRate({force:false})` → `skipped: true, reason: 'fresh'`, no extra request), persists across reload.
  - Manual override: apply 7.25 via button / Enter 7.3; validation 0.1 / abc / empty rejected with Chinese errors and no rate change; manual draft preview `按输入中的汇率 7.5 预览` not overwritten while dirty even after an auto refresh; manual mode pauses network calls (`立即更新` hidden, `恢复自动汇率` shown); persists across reload; switching currency code USD↔CNY preserves manual mode/rate.
  - Restore auto: success fetches primary 6.7084 with toast `已恢复自动汇率 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）`; failure keeps last manual value 7.25, switches to auto mode (`自动更新 · 每日一次`) with warning error block `当前沿用上次汇率 1 USD = 7.25 CNY…`, source label stays `手动设置` until next successful auto fetch (observation D-8).
  - Converted amounts: at 6.7084 dashboard 186525 → **+¥12,512.84**, after-split 167872 → **+¥11,261.53**, balance 5186525 → **¥347,932.84**; $100 cost preview **+¥670.84** stored as 10000 USD cents; at 7.2 default dashboard +¥13,429.80 / +¥12,086.78 / ¥373,429.80; at 7.25 dashboard +¥13,523.06 / +¥12,170.72 / ¥376,023.06; at 6.7 fallback +¥12,497.18 / +¥11,247.42.
  - Source notes: topbar group title/aria description `1 USD = X CNY（source）· 仅折算显示，账本与录入仍以 USD 记账` with `· 自动更新失败` suffix on auto error; cash summary note `显示货币 CNY · 1 USD = X CNY（source） · 账本以 USD 记账` with `· 自动更新失败，沿用当前汇率` on error; dashboard meta `显示 CNY · 1 USD = X CNY · source · 账本以 USD 记账`; zero tick `¥0`/`$0` on cumulative chart; dashboard/cash/cost ledger stay USD-backed.
- **Cash ROI replaces 回本:**
  - `src/**` contains zero `回本` (static scan); all rendered routes contain no `回本`; dashboard header subtitle and CommandPalette description mention `现金 ROI`.
  - ROI = 已落袋净收益 ÷ 已支付成本; unclamped; `—` when costs ≤ 0 with caption `暂无成本投入，无法计算 ROI`; `0.0%` when net zero with positive costs; explicit `+`/`−` signs otherwise.
  - Dashboard hero `cash-roi` verified: `—` (no costs), `0.0%` (cost $720 = paid $720, neutral `text-ink-2`), `+300.0%` (cost $500 / paid $2,000, emerald, caption `净收益 +$1,500.00 ÷ 成本 $500.00`), `−40.0%` (cost $500 / paid $300, coral), `+417.2%` (demo cost $174 / paid $900). Multi-firm strip shows per-firm ROI (+300.0% / —).
  - Account detail `roi-value` verified: `—` (`aria-label="ROI —（暂无成本投入）"`, caption `暂无成本投入，无法计算 ROI`, `text-ink-3`), `−100.0%` (cost $100, no payout, coral), `0.0%` (paid $100, neutral `text-ink`), `+50.0%` (cost $400/paid $600, emerald), `−25.0%` (cost $800/paid $600, coral), `+113.9%` unclamped (cost $1,000/paid $2,139, emerald, aria `ROI +113.9%`), captions `净收益 ±$X ÷ 成本 $Y`; real backend test 5 verifies +100.0% on real data.
- **Trading Desk Cockpit dashboard:**
  - Header: eyebrow `TRADING DESK · OVERVIEW`, h1 `交易台总览`, meta `金额单位 USD · 账号与动态不随区间变化` (CNY meta includes rate/source), inline marketing subtitle removed.
  - Unified hero (`section[aria-label="对账单：现金与交易业绩"]`): 已落袋净收益 + ROI + inline InfoHint, cash equation `实际到账 − 已支付成本 = 已落袋`, three cash cells (实际到账出金 / 已支付成本 / 在途出金), P&L ladder (平仓盈亏 / 佣金 / 其他调整 / 手工收益 → 分成前交易净盈亏 → 分成影响 → 分成后交易净收益), cost-net lines only when total costs > 0 (`分成前净收益（扣成本）` / `分成后净收益（扣成本）` hidden at 0), trading-day stats aria-label `交易天数 11，盈利天数 7，亏损天数 4`.
  - Date range: inline chips 全部/本月/今年/近30天/自定义; custom from/to validation (`开始日期不能晚于结束日期，当前仍显示上一次有效区间。`), restricted 2026-12-02..04 → pre +$1,588.72 / post +$1,429.85 / 3 交易日 / 3 Tape rows; accounts & activity unaffected by range.
  - Cumulative chart: series switch with colored legend dots (cash `rgb(230,180,92)` amber, pre `rgb(127,180,255)` blue, post `rgb(143,211,208)` teal); neutral ink main value with `累计为正/负` badge; defaults to post when no cash flow activity, cash when cash flows exist; no duplicate visible `区间变动` block; `期末累计 · …` labels + chart aria summary; `$0`/`¥0` axis tick.
  - Daily P&L Tape: subtitle `按交易日倒序` (no `发散条以零轴为中心`); 11 days / 7 wins / 4 losses; max-profit day 12/03 +$537.80 / max-loss day 12/11 −$490.27; default 8 rows (newest first, 42px row, 336px viewport); row `title`/`aria-label` full breakdown; `流水`/`手工`/`估算` markers; zero-axis diverging bars (profit green / loss coral); expand button `展开全部 11 天` with `aria-expanded`/`aria-controls` → all 11 rows in same fixed 336px viewport (`overflow-y:auto`, scrollHeight > clientHeight, scroll rail visible, footer outside viewport never covers rows, scroll to bottom reaches 12/02 intact), button changes to `只看最近 8 天`, hint `滚动查看全部 11 天`; collapse returns to 8 rows. Performance-only import shows `估算` marker on estimated rows + header `含估算日：…（展开查看/滚动查看）`.
  - Accounts & firms panel: single firm → no 机构摘要 strip, account link shows status/split/firm/type/已落袋/分成前→分成后/balance; multi-firm → compact `机构摘要 · N 家` strip with neutral `bg-ink-3` dot, per-firm 4 aligned rows (已落袋净收益 / 成本 / ROI / 分成前 → 分成后), no old `机构表现` heading; `全部账号` → `#/accounts`.
  - Recent activity: subtitle `最新 4 条 · 不随区间变化`, vertical list capped at 4 with first `<time>` rows, oldest dropped, `全部` header link + `资金流水` footer link → `#/cash`, full title wraps (no truncate), header/subtitle not clipped at 1024/768 (recent activity panel measured with `scrollWidth <= clientWidth`).
  - Layout/responsive verified: at 1440 and 1024 chart+Tape row and accounts+activity row sit side-by-side with equal card bottoms (1440 chart/Tape 571px group observed); at 768 stacked single-column; no horizontal overflow; page-height bounds 1440 1250–1800, 1024 1350–2100, 768 2200–3200; CNY hero net/ROI single-line at 768/1024/1440 (no orphan wrap).
  - Foundation 1024 fixes re-verified: sidebar local-ledger chip is a focusable `本地账本 · 自动保存` control (also tooltip), topbar search placeholder shows `搜索页面` below 1280 and `搜索页面…` at 1440; shell focus/tab tests still pass.
- **Onboarding/empty/error states:** onboarding empty state preserved (h1 `交易台总览`, seed button, `已落袋净收益 = 实际到账出金 − 已支付成本`, create/import actions, no fake `cash-net`); unknown account detail id shows not-found + back link; loading skeletons/error components remain in DashboardStates (forced error state not automated, see §3.4).

### 3.3 Earlier Phase 2/3/4 coverage still green

All Phase 2/3/4 assertions remain in place and pass: onboarding/totals/date presets/chart series; status switching all five states + history; cost/manual P&L/pending→paid payout/split effective-dating; settings sync-defaults (update non-custom, skip custom); import preview/commit/receipt/duplicate/rollback/re-import + in-page firm + neutral duplicates + real blocker mapping + Performance-only estimated days; HTTP settings CRUD, import lifecycle + API totals (186525 / 167872, 11 days, balance 5186525), status switch, ledger/split reconciliation; F-01…F-09 resolved; Oil UI/UX Phase 4 checklist still all **Verified** except O-04 contrast **Partially verified** (sampled pages only); copy-account, no-auto-fill payout/标记到账, 更多 menu, settings layout and contrast tests remain green.

### 3.4 Not automated / manual-only

- **Live FX network / scheduler:** tests never call the real providers (`VITE_FX_AUTO=0` + route stubs). `App.tsx` mount/focus/hourly auto-refresh wiring is validated by unit/integration tests and code inspection; the daily cache skip is asserted via `refreshDailyFxRate({force:false})` returning `reason:'fresh'` with zero requests, and `VITE_FX_AUTO=0` is asserted to produce zero mount/focus calls on settings. Real provider availability/CORS/JSON formats should be spot-checked manually when network permits (providers can be slow/blocked depending on network; docs/QA notes real `ExchangeRate-API` returned ~6.7 CNY/USD vs 7.2 fallback during implementation).
- **Browser-only:** no Tauri desktop build/installer smoke; no live FX websocket/other currencies/non-USD base (out of scope by design).
- **Other manual/partial areas:** cancelled payout UI flow, cost/payout delete + undo UI, non-continuous balance-chain warning in UI, skip/existing external-account resolution via UI, forced dashboard error+retry state, `prefers-reduced-motion`, exhaustive contrast every page/state (sampled dashboard micro-labels/detail/placeholder), 390 px layout, long-name/large-number stress, cancelled/delete flows, 复制账号 in HTTP mode (mock-only; backend account creation covered by HTTP test 5).
- **Test-environment caveats:** FX failure tests use invalid 200 payloads to keep console clean; HTTP/timeout branches of provider fetching are unit-tested. Screenshots start the mock server with `VITE_FX_AUTO=0` and stub providers to show the auto-fetched 6.7084 state.

## 4. Findings & observations

### 4.1 Phase 2 findings — resolution status (unchanged)

| ID | Finding | Status | Evidence |
| --- | --- | --- | --- |
| F-01 | Toast covered Sheet footer | **Resolved** | `regression-fixes` F-01; `768/toast-sheet.png` |
| F-02 | StatusMenu keyboard focus broken | **Resolved** | `shell.spec.ts` StatusMenu test |
| F-03 | AccountDetail sheets lost focus on close | **Resolved** | `shell`, `accounts-more`, `payout-flows` focus restore checks |
| F-04 | Wide tables clipped at 1024/768 | **Resolved** | `regression-fixes` F-04 at 1024/768 |
| F-05 | Mock kept +$1,865.25 on rolled-back import | **Resolved** | `import`, `dashboard`, HTTP test 2 |
| F-06 | Duplicate preview showed zeroed reconciliation grid | **Resolved** | `import`, `import-phase4` zero-new cards + neutral state |
| F-07 | KPI sub-line wrapped lone "$174.00" | **Resolved** | `regression-fixes` F-07 + Phase 5 KPI ROI checks |
| F-08 | 768 account-detail breadcrumb truncated | **Resolved** | `regression-fixes` F-08 |
| F-09 | Competing amber primaries | **Resolved** | `regression-fixes` F-09; `settings-phase4` seeded/empty one-amber checks |

### 4.2 Phase 5 observations / non-blocking discrepancies

- **D-8 Restore-auto failure leaves `rateSource: manual` while `rateMode` is `auto`:** after a failed `恢复自动汇率`, the last manual rate is kept (e.g. 7.25), badge switches to `自动更新 · 每日一次` with a visible error warning, and `fx-source-label` still reads `来源：手动设置` until the next successful auto fetch. This matches "failure keeps value and switches auto with warning" but is a slightly odd intermediate state; tested as-is.
- **D-9 `VITE_FX_AUTO=0` only affects `ensureDailyFxRate`:** in normal dev/prod builds without the flag, mount/focus/hourly refresh is active and shows default 7.2 only until first success; with all providers failing the first time it keeps 7.2 and writes `rateFetchedOn` today to prevent repeated auto retries. Playwright sets the flag for determinism; unit tests cover scheduler/cache logic.
- **D-10 Provider labels/dates:** ExchangeRate-API date comes from `time_last_update_utc` normalized to UTC date; jsDelivr date from payload `date`; Frankfurter date from payload `date`. In CNY dashboard meta, source text can contain internal `·` separators (`Currency API · jsDelivr · 2026-12-20`), making the meta line long at 1024/768; it wraps without overflow in captures. Rate formatting trims zeros (`6.7`, `7.2`, `6.7084`).
- **D-11 ROI color semantics:** dashboard hero uses `text-ink-2` for undefined/zero ROI, `text-profit`/`text-loss` for non-zero; account detail uses `text-ink-3` for undefined, `text-ink` for zero, emerald/coral for positive/negative. ROI is unclamped (demo data +417.2%, synthetic +300.0% / +113.9% verified); costs non-positive yields `—` with caption.
- **D-12 Dashboard rework adjustments (final v2):** header inline subtitle and Tape `发散条以零轴为中心` subtitle removed; Tape subtitle is `按交易日倒序`; chart header duplicate `区间变动` removed (aria summary still mentions it for screen readers); `分成前/后净收益（扣成本）` lines only when costs > 0; estimated-row markers/hints added; recent activity subtitle shortened to `最新 4 条 · 不随区间变化` with wrapping titles; foundation 1024 sidebar chip/search placeholder updated. Tests assert final DOM/copy.
- **D-13 Phase 4 observations still true:** cash mark-paid sheet title `编辑出金` vs detail `标记到账`; duplicate unknown-type seeded case reports 2 blockers until mapping; currency group breakpoint ≥640/compact <640; payout paid-net field shows `0.00` placeholder while value is empty; 更多 menu refocuses trigger before sheet; settings local ledger summary line replaced tiles; O-1 rate trim / O-2 cost preview sign / O-4 768 dashboard watchlist compact.
- **D-14 Phase 6 observations:** (a) long-idle E2E scenarios are built with mock-isolated firm/account/manual P&L entries (100% split) + custom date range rather than importing 83 days of CSVs; this keeps other tests untouched and makes the 77 leading idle days explicit. (b) Fold eligibility uses `delta === 0` OR unchanged cumulative value; a leading zero day is counted as idle (77 days for Oct 1–Dec 16), and 10 is the inclusive minimum threshold. (c) All-flat series (`现金累计` with no cash flows) do not show folding controls or a zero-line chart; they show compact message + empty-state footer `虚线：零值基准`. (d) Fold labels choose full/two-line/rotated layout by estimated text vs band width; our 1440/1024/768 scenarios exercise full-mode labels (narrow rotated/two-line modes are not hit by these data volumes, though code paths exist). (e) `primitives.test.tsx` was stale after foundation's collapsed sidebar chip; updated the assertion only (no product code).

## 5. Screenshot review summary (Phase 5/6)

- **Set:** 86 captures in `screenshots/{1440,1024,768}/`; `screenshots/report.json` clean: 0 console errors, 0 page errors, 0 error boundaries, 0 placeholders, `overflowX: false`, empty `overflowOffenders` on all 86, 0 failed, 0 skipped.
- **Reviewed this pass (Phase 6):** `1440/dashboard-fold-idle.png`, `1440/dashboard-fold-idle-cny.png`, `1440/dashboard-fold-idle-full.png`, `1440/dashboard-fold-flat.png`, `1440/dashboard-fold-multi.png`, `768/dashboard-fold-idle.png`, `768/dashboard-fold-idle-cny.png`, `768/dashboard-fold-multi.png`, `1024/dashboard-fold-idle.png`; plus automated geometry/tick/label checks on all 86 captures.
- **Phase 6 positives confirmed visually:**
  - Folded idle 1440/768: leading 77-day zero run is compressed into a narrow shaded band (~29% of axis) with label `≈ 77 天无变动`, dashed boundary + break slash; last 6 active days rise clearly to `+$2,978.04` and dominate the right side; subtitle `非等距时间轴 · 按当前区间累计`; footer `83 个自然日 · 已折叠 77 天无变动`; `折叠无变动` highlighted vs `完整时间轴`.
  - CNY fold: same band/label/footer in Chinese currency, final `+¥21,441.89`, axis zero tick `¥0`, right tape amounts converted; no clipping at 1440/768.
  - Full timeline: zero baseline spans the full 83 equal-day axis (showing why folding is needed) with ticks 10/01…12/22 evenly spaced, label `连续日历轴 · 按当前区间累计`, footer `83 个自然日 · 未折叠`, `完整时间轴` highlighted.
  - Flat: compact centered message `所选区间该口径无变动` + `「现金累计」全区间累计均保持不变。`, header `$0.00` + `累计持平`, footer `虚线：零值基准` + `83 个自然日`, no fold controls/ticks.
  - Multi-band 1440/768: 3 shaded bands with labels `≈ 14 天无变动`, `≈ 35 天无变动`, `≈ 32 天无变动` placed top-left/top-middle/bottom-right, non-overlapping, active steps Oct 15 / Nov 20 visible, footer `已折叠 81 天无变动`.
- **Phase 5 set:** 71 captures reviewed previously (dashboard/cockpit/CNY/FX manual+error/ROI/multi-firm/import); unchanged and still clean.

## 6. Acceptance matrix — final status

Legend: **PASS** automated and green; **PASS (API+UI)** asserted at API level and UI; **PASS (MANUAL)** reviewed via screenshots; **PARTIAL** main path automated, edge cases left to backend/manual.

### 6.1 Accounting numbers

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| A1 | Seed demo dashboard | pre-split `186525` ($1,865.25); after-split `167872` ($1,678.72) | **PASS (API+UI)** mock + HTTP |
| A2 | Daily rows | 11 trading days; 7 profitable / 4 loss; 12/01 funding-only excluded | **PASS (API+UI)** |
| A3 | 12/02 rollup | 12/03 00:35 + Date=2026-12-02 → 12/02; pre 53302, after 47972 at 90% | **PASS (API+UI)** |
| A4 | Latest balance | `5186525` ($51,865.25), date 2026-12-21; funding excluded from P&L | **PASS (API+UI)** |
| A5 | Both files | 418 cash events; 146 trades, gross 258350, 145 matched / 1 unmatched; no double count | **PASS (API+UI)** |
| A6 | No double counting | Ledger (+manual) only inside Cash History coverage; Performance-only days flagged estimated | **PASS (UI)** |
| A7 | Manual P&L | Signed amount in day preSplit, scaled by that day's rate | **PASS (UI + API)** |
| A8 | Breakdown sums | Components add to pre; account + dashboard roll-ups agree | **PASS (UI + API)** |

### 6.2 Cash truth & cash flows

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| C1 | Costs | Non-refund add, refund subtracts, never scaled by split | **PASS (UI + API)** |
| C2 | Cost ownership | Account cost in account + global; firm-level cost only global | **PASS (UI)** |
| C3 | Pending payouts | Excluded from paid/cash; counted in pendingOut by requestedOn | **PASS (UI + API)** |
| C4 | Paid payouts | Requires paidOn + netCents; paidOut = net; expected at paidOn rate; ratio & variance shown | **PASS (UI + API)** |
| C5 | Cancelled payouts | Excluded from all cash metrics | **PARTIAL** (option present; backend-tested; UI flow not automated) |
| C6 | Cash truth | cashNet = paid net − costs; preSplitNet/afterSplitNet subtract costs | **PASS (UI + API)** |
| C7 | Cash flows | Per-date costs / paid net / net rendered | **PASS (UI)** |
| C8 | Date range filter | Inclusive from/to, presets + custom, invalid range alert | **PASS (UI)** (dashboard date filter verified; cash ledger date filter not separately asserted) |
| C9 | Summary strip semantics | Costs/paid-out/pending positive neutral; only cash net signed/colored; currency note kept | **PASS (UI + MANUAL)** |
| C10 | Ledger sign & status | Costs `−` coral, refunds/paid actual `+` emerald; `data-row-status`; pending 标记到账 in table + cards | **PASS (UI + MANUAL)** |
| C11 | Cash ROI | ROI = cashNet / totalCosts, `—` when costs ≤ 0, unclamped, emerald/coral/neutral, captions | **PASS (UI + API)** (`roi.spec`, HTTP test 5) |

### 6.3 Lifecycle & status

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| S1 | Status switching | Eval → Funded → Live → 已爆仓 → 已关闭 → Funded; active count updates | **PASS (UI + API)** |
| S2 | Status history | Initial + each change recorded newest first, current marked | **PASS (UI + API)** |
| S3 | Closed-on independence | `closedOn` optional & independent | **PARTIAL** (not exercised end-to-end) |
| S4 | Badges | 5 distinct labelled statuses, non-color-only | **PASS (MANUAL)** |
| S5 | Undo/toast | Toast with 撤销 on status switch | **PARTIAL** (toast + undo visible; click not asserted) |
| S6 | Keyboard status menu | Focus enters, Arrow/Escape/Tab work | **PASS (UI)** |

### 6.4 Split effective-dating & negative days

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| P1 | Effective-dated change | Row inserted/replaced per date with account_override; earlier days unchanged | **PASS (UI + API)** |
| P2 | Negative-day scaling | Negative pre-split scaled by same rate, half away from zero | **PASS (UI + API)** |
| P3 | Per-day rounding | afterSplit per day; totals sum of days (`167872`) | **PASS (UI + API)** |
| P4 | Source resolution | custom → account_override; plan → account_type; else firm_default | **PASS (UI + API)** |
| P5 | Explicit sync defaults | Skips custom, updates non-custom from effective date, returns count | **PASS (UI)** |
| P6 | Split comparison | Pre vs post side-by-side, per-day rate, history table | **PASS (UI)** |

### 6.5 Cost / payout CRUD & quick actions

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| M1 | Create cost | Cost sheet via quick action / detail; categories incl. refund; validation | **PASS (UI)** (USD + CNY) |
| M2 | Edit/delete cost | Edit/delete with ConfirmDialog + undo toast | **PARTIAL** (buttons/undo present; edit/delete UI flow not automated) |
| M3 | Paid payout no auto-fill | Switching to 已到账 leaves net blank + disabled save; ratio/diff hidden until net entered | **PASS (UI + HTTP)** |
| M4 | 按估算填入 | Explicit button fills estimate ($900 on $1,000 at 90%), enables save; override to $880 → 88% / −$20.00 | **PASS (UI)** |
| M5 | 标记到账 from pending | Cash row + detail blank-net paid state; toast 已标记到账; ledger/summary/KPI/API update; focus restored | **PASS (UI + API)** |
| M6 | Paid edit keeps net | Saved net shown; leaving/re-entering 已到账 clears + disables save | **PASS (UI)** |
| M7 | Quick-action query params | Cost/payout/account/new/pnl/split open sheets and are cleared | **PASS (UI)** |

### 6.6 Import preview / commit / duplicate / rollback

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| I1 | Empty import page + real file input | Dropzone, history empty state, both CSVs via input[type=file] | **PASS (UI)** |
| I2 | Header detection | Performance vs Cash History by header | **PASS (UI)** (wrong-header not automated) |
| I3 | External account resolution | Create / existing / skip; alias auto-maps after commit | **PASS (UI + API)** (create + existing; skip not automated UI) |
| I4 | Performance binding | Auto-bind to new cash target; manual assignment when needsAccount | **PASS (UI)** |
| I5 | Unknown cash type mapping | Unmapped blocks with 暂不可提交 + blockers; mapping unblocks | **PASS (UI)** (`import-phase4`) |
| I6 | Balance-chain warning | Non-blocking warning | **PARTIAL** (sample continuous; non-continuous backend-tested) |
| I7 | Preview totals & daily preview | Totals over importable rows only; daily preview per file | **PASS (UI + API)** |
| I8 | Commit & receipt | Account created, events/trades written, receipt counts, dashboard updated | **PASS (UI + API)** |
| I9 | Duplicate re-import neutral | 已导入过 + zero-new card; 无新增记录; commit disabled; no blocker wording/list | **PASS (UI + HTTP)** |
| I10 | Rollback | Confirm → removed, history 已撤销, dashboard zeroed, account kept, re-importable | **PASS (UI + API)** |
| I11 | Rollback confirm | ConfirmDialog consequences + cancel | **PASS (UI)** |
| I12 | Rolled-back activity amount | No positive P&L amount on rolled-back import | **PASS (UI)** |
| I13 | Rules disclosure | Collapsed default, aria-expanded toggles, 3 rule headings | **PASS (UI + MANUAL)** |
| I14 | In-page 新建机构 | Stays on `#/import`, files/preview kept, auto-selected, toast, 88% default split; preview re-runs | **PASS (UI + API)** |
| I15 | Post-commit clean workspace | Receipt + 0 files, no pending wording; 继续导入 resets clean dropzone | **PASS (UI + MANUAL)** |
| I16 | Estimated-day Tape markers | Performance-only rows show visible 估算 marker; header `含估算日` hint with hidden dates; expands to 11 estimated rows | **PASS (UI)** (`import.spec`) |

### 6.7 Settings & accounts CRUD

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| T1 | Onboarding empty state | Fresh state onboarding with 新建机构 / 载入示例数据 / 导入 Tradovate | **PASS (UI + API)** |
| T2 | Firm & plan CRUD | Create/edit/delete firm + plan; delete confirmations | **PASS (UI + API)** |
| T3 | Account create/edit/delete | Create via `#/accounts?new=1` / header; edit/delete | **PASS (UI)** create + API cleanup; edit/delete UI **PARTIAL** |
| T4 | Empty / not-found states | Accounts, cash, import history, unknown account id, dashboard onboarding | **PASS (UI + MANUAL)** |
| T5 | Sheet focus restoration | Trigger refocused after Escape/close (Settings, AccountDetail, copy, ConfirmDialog, cash payout) | **PASS (UI)** |
| T6 | 复制账号 | List + 更多 menu detail entry; inherited/custom split; Eval + today; zero ledger; originals untouched | **PASS (UI + API)** mock; HTTP create path covered |
| T7 | 本地账本 summary | Single summary line counts, no 7 tiles; updates; 打开总览 when seeded; hidden when empty | **PASS (UI + MANUAL)** |
| T8 | Empty-state CTA hierarchy | Top panel one amber primary, secondary 新建机构; local card seed secondary; sync disabled + helper | **PASS (UI + MANUAL)** |
| T9 | Sync/rules alignment | `items-start`, headings top-aligned; two columns at 1440 | **PASS (UI)** |
| T10 | Foundation 1024 fixes | Sidebar state chip focusable/tooltip `本地账本 · 自动保存`; search placeholder `搜索页面` <1280 / `搜索页面…` 1440 | **PASS (UI + MANUAL)** (shell focus tests + captures) |

### 6.8 Display currency & auto FX

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| CU1 | Default USD / deterministic test env | USD formatting, group `显示货币`, no storage override, no auto fetch with VITE_FX_AUTO=0 | **PASS (UI)** |
| CU2 | CNY at 7.2 default | +¥13,429.80 / +¥12,086.78 / ¥373,429.80 across dashboard/accounts/detail/cash; ¥0 cumulative tick | **PASS (UI + HTTP)** |
| CU3 | Inputs stay USD | 记成本 input `$ / USD`, raw 600, CNY preview +¥4,320.00; saved 60000 USD cents | **PASS (UI + API)** |
| CU4 | Manual rate 7.25 | Preview before apply, toast 已应用手动汇率…, +¥13,523.06 / +¥12,170.72 / ¥376,023.06, cost −¥4,350.00, manual badge/source, persistence | **PASS (UI)** |
| CU5 | Validation | 0.1 / abc / empty rejected with Chinese errors; applied rate/manual mode untouched | **PASS (UI)** |
| CU6 | Enter apply + draft preview | Enter applies manual rate; dirty draft preview not overwritten by auto refresh | **PASS (UI)** |
| CU7 | Back to USD / persistence | Exact USD values return; storage full state survives reload; ledger still USD cents | **PASS (UI + API)** |
| CU8 | Topbar responsive | Group at 1440/1024/768; compact at 600; title/aria description includes rate + source; toggles preserve rateMode; no header/doc overflow | **PASS (UI + MANUAL)** |
| CU9 | Settings panel auto state | Auto badge `自动更新 · 每日一次`, default hint, `立即更新`, current rate/source/fetched, 币种→汇率→预览 + full-width preview, source order copy, old `恢复默认 7.2` removed | **PASS (UI + MANUAL)** |
| CU10 | Auto primary success | 6.708389 → 67084 → 6.7084; toast `汇率已更新为 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）`; dashboard +¥12,512.84 / +¥11,261.53 / ¥347,932.84; $100 cost preview +¥670.84 led to 10000 USD cents; notes on topbar/cash/dashboard | **PASS (UI + API stub + MANUAL)** |
| CU11 | Once-per-day cache | After fetch, `rateFetchedOn` = local today; non-forced `refreshDailyFxRate` returns skipped/fresh with zero extra provider calls; reload persists and no auto call | **PASS (UI + module)** |
| CU12 | Fallback chain | Primary invalid → jsDelivr 6.7123 (Currency API · jsDelivr · 2026-12-20); primary+jsDelivr invalid → Frankfurter 6.7 (ECB · Frankfurter · 2026-12-19); no error blocks | **PASS (UI stub)** |
| CU13 | All-provider failure | Keeps default/last rate (7.2 from default), gentle `fx-rate-error` + default-hint replacement, error toast `未能更新自动汇率`, no crash; stores today + error; non-forced retry skipped; reload persists warning | **PASS (UI stub + MOCK)** |
| CU14 | Failure notes | Topbar title ends `自动更新失败`; cash note `显示货币 CNY · 1 USD = 7.2 CNY（默认备用汇率） · 自动更新失败，沿用当前汇率 · 账本以 USD 记账` | **PASS (UI)** |
| CU15 | Manual pause | No immediate-refresh button in manual mode, zero provider calls on apply/validation/reload; `恢复自动汇率` shown | **PASS (UI)** |
| CU16 | Restore auto success | Calls primary, updates rate/source/fetched, toast `已恢复自动汇率 1 USD = 6.7084 CNY（ExchangeRate-API · 2026-12-21）`, badge auto, draft reset | **PASS (UI stub)** |
| CU17 | Restore auto failure | Keeps last 7.25, switches auto badge, shows `未能恢复自动汇率` toast + warning block `当前沿用上次汇率 1 USD = 7.25 CNY…`, source stays 手动设置 until next success, `立即更新` visible, no crash | **PASS (UI stub + MANUAL)** |
| CU18 | Non-USD base / live FX / other currencies | Not supported by design (display-only reference conversion) | Out of scope |

### 6.9 Responsive, keyboard, accessibility

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| R1 | 1440×900 | 232px sidebar; cockpit hero/chart/tape/accounts/activity above fold portion; page height within 1250–1800 | **PASS (UI + MANUAL)** |
| R2 | 1024×768 | 64px icon rail; two-column rows still fit; no clipped headings/subtitles; sidebar chip/search fixes hold; no overflow | **PASS (UI + MANUAL)** |
| R3 | 768×1024 | Single column stack; hero net/ROI single-line; Tape 8-row viewport; compact controls fit; no overflow | **PASS (UI + MANUAL)** |
| R4 | Ctrl+K palette | Opens, filters, arrows, Enter navigates, Escape closes/restores; no `#/` fragments, single Esc hint, no PROPSTATS TERMINAL; description mentions 现金 ROI | **PASS (UI)** |
| R5 | Focus-visible | 2px amber ring on every one of 30 Tab stops | **PASS (UI)** |
| R6 | Overlays & focus | Sheet trap + Escape + focus restore; reduced-motion not tested | **PASS (UI)** |
| R7 | Toast placement | Top-center below topbar, never covers sheet footers | **PASS (UI + MANUAL)** |
| R8 | Status menu keyboard | Focus enters; Arrow/Escape/Tab work | **PASS (UI)** |
| R9 | 更多 menu keyboard | Enter/Space/Arrow/Home/End/Escape/Tab; items open sheets/dialogs; focus restore | **PASS (UI)** |
| R10 | Contrast (AA) | `--ink-3 #909CAC` 6.22:1 on surface-2 / 6.64:1 on surface-1; micro-labels ≥4.5; detail small ink-3 ≥4.5; placeholder solid ink-3 ≥4.5; `--ink-4` decorative only | **PASS (automated samples) / PARTIAL** (not every page/state) |
| R11 | Touch targets | ≥36px desktop; 44px narrow not measured | **PARTIAL** |
| R12 | Loading / error states | Skeletons awaited by harness; InlineError present; empty states asserted | **PARTIAL** (forced error+retry not automated) |
| R13 | Overflow & long content | No page overflow on all 71 captures; no overflow offenders; 1024/768 headers unclipped; long-name stress not automated | **PASS (probe) / PARTIAL** |

### 6.10 Charts, tables & Tape

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| V1 | Cumulative chart | Series switch cash/pre/post, colored legend dots, neutral main value + 累计为正/负 badge, aria summary, `$0`/`¥0` tick, no duplicate 区间变动 block; default post without cash flows / cash with cash flows | **PASS (UI + MANUAL)** |
| V2 | Daily P&L Tape | 8-row 42px fixed viewport, expand to 11 scrollable rows (rail, hint, footer outside), collapse back; title/aria full breakdown; extremes 12/03 +$537.80 / 12/11 −$490.27; zero-axis profit/loss bars; source/estimated markers | **PASS (UI + MANUAL)** |
| V3 | Chart interaction | Cumulative keyboard arrow/home/end accessible; hover tooltip not automated | **PASS (UI) / PARTIAL (hover)** |
| V4 | Tables | Sticky header styling, right-aligned tabular money, row hover, badges; 1024 fits; card fallback 768; TradesTab exception rows + load-more | **PASS (UI + MANUAL)** |
| V5 | 复制账号 presentation | List icon button, detail via 更多, compressed description/hints, sheet prefilled config | **PASS (UI + MANUAL)** |
| V6 | Tape estimated days | Visible `估算` marker per estimated row; header `含估算日` hint lists off-screen estimated dates and toggles 展开查看/滚动查看 | **PASS (UI)** (`import.spec`) |

### 6.11 ROI (Phase 5)

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| RO1 | No `回本` term | Static `src/**` scan zero hits; rendered dashboard/accounts/detail/cash/import/settings zero hits; header subtitle + palette say 现金 ROI | **PASS (UI + static)** |
| RO2 | Dashboard hero ROI | — (no costs) neutral; 0.0% (paid=costs $720) neutral; +300.0% (cost 500/paid 2000) emerald; −40.0% coral; captions `净收益 ±$X ÷ 成本 $Y` | **PASS (UI)** |
| RO3 | Firm strip ROI | Per-firm ROI +300.0% / —; neutral ink dot; 4 aligned rows; `分成前 → 分成后` labels | **PASS (UI + MANUAL)** |
| RO4 | Account detail ROI | — / −100.0% / 0.0% / +50.0% / −25.0% / +113.9% unclamped; colors ink-3/ink/loss/ink/profit/loss/profit; captions; aria labels | **PASS (UI)** |
| RO5 | Real backend ROI | Test 5 HTTP Ledger cost 250 / paid 500 → detail `+100.0%`, dashboard `+100.0%` | **PASS (API+UI)** |

### 6.12 Dashboard Trading Desk Cockpit (Phase 5)

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| DB1 | Header/meta/onboarding | `TRADING DESK · OVERVIEW` + `交易台总览`; meta USD `金额单位 USD · 账号与动态不随区间变化`; CNY meta with rate/source; onboarding preserved; inline subtitle removed | **PASS (UI + MANUAL)** |
| DB2 | Unified hero | 已落袋 + ROI + cash equation + 3 cash cells + P&L ladder + cost-net lines only when costs > 0 + trading-day stats | **PASS (UI + MANUAL)** |
| DB3 | Date range | Presets 全部/本月/今年/近30天/自定义 labels; 2026-12-02..04 → pre +$1,588.72 / post +$1,429.85 / 3 交易日; invalid range alert + last valid kept; accounts/activity unaffected | **PASS (UI)** |
| DB4 | Layout/responsive | Chart+Tape and accounts+activity side-by-side at 1440 & 1024, bottom-aligned; stacked at 768; no overflow; page-height bounds; headers unclipped | **PASS (UI + MANUAL)** |
| DB5 | Single vs multi-firm | No strip single firm; `机构摘要 · 2 家` multi-firm with ROI, neutral dot, unified labels; no old 机构表现 | **PASS (UI + MANUAL)** |
| DB6 | Recent activity | Vertical list max 4, title wraps, subtitle `最新 4 条 · 不随区间变化`, 全部 + 资金流水 → `#/cash`, `共 N 条记录` | **PASS (UI + MANUAL)** |
| DB7 | CNY hero single-line | Net/ROI stay single-line without orphan wrap at 768/1024/1440, fits width | **PASS (UI)** |
| DB8 | Loading / error | Skeleton/error components retained in DashboardStates; forced error state not automated | **PARTIAL / MANUAL** |

### 6.13 Phase 4 Oil UI/UX checklist (carried forward)

All 36 Phase 4 items (O-01…O-36 in prior pass) remain green in the 56-test suite and 86-capture run: palette/menu cleanup, currency breakpoint, `--ink-3` contrast tokens + sampled contrast, one amber primary, single-firm/multi-firm dashboard, activity cap, trading layout, chart ticks/zero tick, payouts no-auto-fill/按估算填入/标记到账, condensed KPI, lightweight source tags, exception-only TradesTab, 768 first-screen tabs, import rules/in-page firm/clean post-commit/neutral duplicates/real blockers, settings currency panel/grid/summary/empty CTA, 复制账号, display currency, shell focus and responsive checks. Status unchanged: **all Verified** except **O-04 contrast Partially verified** (automated samples only).

### 6.14 Cumulative chart idle-run folding (Phase 6)

| # | Scenario | Expected | Status |
| --- | --- | --- | --- |
| F1 | Fold threshold | Idle runs (`delta===0`/unchanged value) ≥ 10 days fold to 2.5 units; 9-day gaps stay expanded (pure unit + E2E Dec 8–22 vs Dec 7–22) | **PASS (UI + Vitest)** |
| F2 | 83-day user scenario | 77 leading idle days + 6 active days → +$2,978.04; default `folded`; band `2026-10-01`–`2026-12-16` / 77 days; label `≈ 77 天无变动`; footer `83 个自然日 · 已折叠 77 天无变动`; subtitle `非等距时间轴 · 按当前区间累计`; aria `已折叠 77 天无变动（1 段）` | **PASS (UI + MANUAL)** |
| F3 | Fold geometry | Fold band small share (18–40% of axis), active tail > 50% of axis and > 1.6× band width; 83-point path spacing shows compressed fold steps vs 1-day active steps; y-axis/final/high/low use full values | **PASS (UI + Vitest)** |
| F4 | Hover & keyboard | Pointer hover band → `折叠段 10/01–12/16 · ≈ 77 天无变动`; hover active tail → 12/22 +$2,978.04; keyboard focus/Home/End/Arrow/Escape reaches day 0 (fold tooltip + live announcement) and active days (12/21 +$2,428.04, delta +$558.04) | **PASS (UI)** |
| F5 | Full timeline toggle | `完整时间轴` → `full`, bands/labels gone, all 83 days equally spaced (max-min gap < 0.06px), footer `83 个自然日 · 未折叠`, aria `完整时间轴未折叠`, `aria-pressed` swaps; toggle back restores folded; switching series or range resets to folded | **PASS (UI)** |
| F6 | Flat / no-gap states | Seed 20-day chart (max weekend gap <10) continuous, no fold controls, footer `20 个自然日` only; seed cash series flat compact message `所选区间该口径无变动` + `「现金累计」全区间累计均保持不变。`, footer `虚线：零值基准`, no ticks/fold controls | **PASS (UI + MANUAL)** |
| F7 | Multi-segment | 3 bands (`14`, `35`, `32` idle days; active Oct 15 / Nov 20) → footer `已折叠 81 天无变动`, aria `（3 段）`, 4 dashed boundaries, labels non-overlapping and inside chart at 1440/1024/768 | **PASS (UI + MANUAL)** |
| F8 | Responsive & CNY | Fold band/labels/ticks/controls not clipped or overlapping at 1440/1024/768; no page overflow; CNY labels/footer/axis `¥0`/final `+¥21,441.89` intact; toggling full/folded in CNY stays clean | **PASS (UI + MANUAL)** |
| F9 | Pure functions | 7 Vitest cases: threshold 9/10, leading/middle/trailing, empty/1/2/flat/83-day, custom options, `nearestChartIndexForUnit` (fold midpoint/tie/clamp/NaN), `computeFoldedXTickIndices` (folded interior skip, min gap, expanded interior ticks) | **PASS (Vitest)** |

## 7. Taste / visual checklist — dark trading terminal (Phase 6)

Run after every visual change: dev server with `VITE_FX_AUTO=0` + `node scripts/qa/screenshots.mjs`; check `screenshots/report.json` (expect `consoleErrors: []`, `pageErrors: []`, `failedCaptures: []`, `skipped: []`, no `overflowOffenders`), then inspect images at 100%.

### 7.1 Forbidden looks
- [x] No lavender/violet/purple anywhere in reviewed Phase 5 captures (dashboard, currency panel states, ROI states, import sheet).
- [x] No neon glow, glassmorphism, rainbow gradients; crisp tonal surfaces + hairline borders.
- [x] No card-soup admin feel; cockpit hero + two-column rows + Tape read as one trading desk.
- [x] Single dark theme; canvas/sidebar/panel/raised tokens consistent.

### 7.2 Typography & hierarchy
- [x] Geist + Geist Mono + Noto Sans SC bundled; clean Chinese rendering.
- [x] Hero 44–60px mono; ROI 24–28px mono; section titles, 11px micro-labels; body 13–14px.
- [x] One focus per screen; one amber primary per page.
- [x] Tabular numerals everywhere money/rates appear; +/− signs explicit; `¥`/`−¥` consistent in CNY; rates trimmed (`6.7084`, `7.2`, `7.25`, `6.7`).
- [x] F-07/F-08 still resolved; condensed KPI with ROI replaces old payback.

### 7.3 Accounting presentation
- [x] Pre-split → post-split paired on dashboard hero, accounts list, detail KPI and daily table/cards; split %/source shown.
- [x] Cash truth visually distinct from P&L; cash equation and three cells; ROI caption explains net ÷ cost.
- [x] Costs 100% trader-borne; firm-level marked; refund copy explains reduction; cash summary neutral, ledger signed.
- [x] Estimated days badge/hint + Tape 估算 marker; funding-only excluded.
- [x] Payouts show gross/expected/actual/ratio/variance only after net entered; pending/paid/cancelled unambiguous.
- [x] 12/03 00:35 rows roll into 2026-12-02.

### 7.4 Badges/charts/states
- [x] Status badges distinct/labelled; keyboard works; palette respected (amber #E6B45C, emerald, coral, warning, info; chart dots amber/blue/teal).
- [x] Zero values render `$0.00` / `¥0.00` / `¥0` / `$0` / `—`; no NaN/undefined/null.
- [x] Loading skeleton, error InlineError, onboarding empty, not-found account present.
- [x] Focus-visible ring on all audited Tab stops; overlays restore focus; toast top-center never covers sheet footer.
- [x] 1440/1024/768 layouts no overflow; 1024 headers unclipped; 768 stacked; CN/EN copy fits.
- [x] Charts: zero baseline, tick labels, colored series legend, neutral main value, divergence bars red/green, keyboard/aria descriptions.
- [x] Phase 6 cumulative-chart folding: shaded idle bands (`≈ N 天无变动`), dashed fold boundaries/break slashes, `非等距时间轴`/`连续日历轴` subtitle swap, footer fold-state summary + `折叠无变动 / 完整时间轴` controls, no fill-rate blowup; active segment clearly dominates 83-day range; flat state uses compact centered message instead of a full zero line; labels/ticks non-overlap at 1440/1024/768 and CNY.

## 8. Remaining risks & honest limitations

- **Auto FX is network-dependent:** providers are free/key-less third-party endpoints (ExchangeRate-API primary, jsDelivr currency-api, ECB Frankfurter). Availability/CORS/response shape can vary by network/region; tests stub HTTP 200 payloads and never call the real internet. During implementation real data showed ~6.7 CNY/USD while the deterministic offline fallback is 7.2; a user offline at first launch sees 7.2 + gentle default hint until 立即更新 succeeds. We did not verify live provider responses in CI; a manual spot-check is recommended when network permits.
- **Startup auto-refresh relies on unit/integration logic:** `VITE_FX_AUTO=0` disables App mount/focus/hourly refresh in Playwright; the scheduler, daily-cache skip and failure-retention behavior are covered by Vitest unit tests (30 passed / 5 files, including 7 new folding tests + existing currency/format tests) and by E2E assertions on `refreshDailyFxRate({force:false})`/persisted `rateFetchedOn`. Live hourly timer and real browser focus events were not end-to-end waited on.
- **Chart folding data shape & label modes:** folding is computed from daily `delta`/cumulative value returned by the dashboard API; E2E scenarios inject manual P&L on a 100%-split account via isolated mock state + custom range rather than importing an 83-day CSV, so real imported long-idle gaps rely on the same tested pure layout function. Runs of 9 days stay expanded and 10 days fold; leading/middle/trailing and multi-band ran in tests. Fold labels use full-mode rendering in our 1440/1024/768 scenarios; the `two-line`/`rotated` narrow-band branches are not exercised by current data widths (manual visual check if very narrow charts or extra-long labels are added). Very long ranges in full-timeline mode (hundreds of equally spaced days) were not stress-tested beyond 83 days.
- **No live FX / non-USD base / other currencies:** display-only conversion with manual or daily auto rate; no websocket streaming, no historical FX, no commodities; ledger stays USD-only and per-field rounding can differ from converting aggregates by ±1–2 CNY cents.
- **Restore-auto failure state:** keeps manual rate under auto badge with `rateSource` still manual until next successful auto fetch (D-8) — acceptable per brief but worth knowing.
- **Tauri:** desktop build/installer not smoke-tested; browser + Chrome channel + real HTTP backend only.
- **Not automated:** cancelled payout UI flow, cost/payout edit/delete/undo UI, non-continuous balance-chain warning UI, skip/existing external-account resolution UI, forced dashboard error+retry state, `prefers-reduced-motion`, exhaustive contrast across every page/state, 390px layout, long-name/large-number stress, 复制账号 in HTTP mode (backend account creation covered), touch/pointer hover on folding bands (mouse hover + keyboard verified), narrow rotated/two-line fold-label modes and >83-day full timelines.
- **Stale docs/observations:** D-13 Phase 4 observations remain valid; O-1 rate trimming / O-2 cost preview sign convention / O-4 768 dashboard compact account rows are intentional/known.
- **Evidence freshness:** screenshots are local (gitignored); regenerate with `node scripts/qa/screenshots.mjs` after any UI change. Mock Playwright starts its own Vite server on 5173 (`strictPort`), HTTP owns 5174 + 8787 with a fresh in-memory DB; ensure no stale dev server holds 5173 before running.
