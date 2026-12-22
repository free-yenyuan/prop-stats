# PropStats

面向 Prop Firm 交易者的本地桌面账户收益管理软件。把「账号花了多少钱」「账户交易赚了多少」「分成后真正能拿多少」「实际到账多少」拆开记清楚。

深色交易终端界面，本地优先：数据保存在本机 SQLite，不上传云端。

## 功能

- **总览**：交易台驾驶舱式布局 —— 已落袋净收益（现金口径）、现金 ROI、在途出金、分成前 / 分成后交易业绩阶梯、累计走势（长时间无变动自动折叠为 `≈ N 天无变动` 窄带，可切换完整时间轴）、每日盈亏 Tape、账号表现与最近动态；支持时间范围筛选。
- **账号**：按 Prop Firm / 账号类型管理账户，记录规模、购买成本、开户日期与 Tradovate 账号编号；**状态由用户自由手动切换**：`Eval`、`Funded`、`Live`、`已爆仓`、`已关闭`，并保留状态历史。
- **资金流水**：购买、激活、重置、月费、数据费、其他费用与费用返还；出金记录区分申请金额、预计到账、实际到账，自动展示实际到账比例与差额。
- **分成规则**：公司默认 → 账号类型/计划 → 单账号自定义；支持按生效日期变更，历史收益按当日生效比例计算，默认值调整不会偷偷改写已有账号。
- **Tradovate 导入**：支持 `Performance.csv`（交易明细）与 `Cash History.csv`（权威资金账本）；按表头自动识别、多文件拖拽、逐文件预览、外部账号关联/新建/跳过、未知 `Cash Change Type` 人工归类、重复导入幂等、余额链检查、整组撤销。
- **手工收益**：非导入日期或非 Tradovate 账号可手工记录每日盈亏（正负均可），按当日分成比例折算。
- **设置**：机构、账号类型/计划、默认分成、同步默认分成到现有账号、计算口径说明。
- **显示货币开关**：顶部栏可在 **USD（原生）** 与 **CNY（按参考汇率折算）** 之间切换。CNY 汇率每个本地自然日自动获取一次，使用免费、无需 API Key 的公开接口：**ExchangeRate-API（open.er-api.com，主）→ Currency API / jsDelivr（备）→ ECB · Frankfurter（备）**；设置页展示来源、汇率日期与更新时间，可「立即更新」、手动覆盖（暂停自动更新）或「恢复自动汇率」。全部失败时沿用上次汇率/默认备用 7.2 并提示。切换只影响展示，账本、录入表单与导入数据始终以 USD 记账，不修改历史数据。
- **复制账号**：账号列表与详情页提供「复制账号」，预填机构、类型、规模、分成与备注，创建独立新账号（默认 Eval，不复制盈亏、成本、出金、导入与 Tradovate 别名）。

## 计算口径

所有金额以整数美分存储（基准货币 USD），分成比例以基点（bps）存储，`9000 = 90%`。显示货币为 CNY 时，仅对展示金额按 `USD 美分 × 汇率` 四舍五入到分进行折算，不改变账本数值。

| 指标 | 公式 |
|---|---|
| 分成前交易净盈亏 | 平仓盈亏 + 佣金 + 手工调整 + 其他费用/收益 + 手工收益 |
| 分成后交易净收益 | 逐账号逐日：`round_half_away(pre × 当日生效分成比例 / 10000)` 后求和（亏损日同比例折算，逐日四舍五入到分） |
| 总成本 | 非返还类成本 − 费用返还；**成本 100% 计入，不参与分成** |
| 分成前 / 分成后净收益 | 对应交易净盈亏 − 总成本 |
| 已落袋净收益（现金） | 已到账出金的实际到账金额 − 总成本；不再重复乘分成 |
| 现金 ROI | 已落袋净收益 ÷ 已支付成本 = (实际到账出金 − 已支付成本) ÷ 已支付成本；有符号 1 位小数（如 `+50.0%`、`0.0%`、`−100.0%`），不设上限；成本 ≤ 0 时无法计算，显示 `—` |
| 在途出金 | 待处理出金的申请金额，不计入已落袋 |

Tradovate 口径：

- `Cash History` 是每日盈亏与余额的权威来源：按 `Date` 列归属交易日（不是 `Timestamp` 的自然日），`Amount` 为逐笔余额。
- `Fund Transaction` 是起始资金/入金，不计盈亏；`Trade Paired` + `Commission` + `Manual Adjustment` 计入净盈亏。
- `Performance` 只作为交易明细与核对，**不重复累加盈亏**；仅当某日期不在任何 Cash History 覆盖范围内时，才以 Performance 毛盈亏作为估算（界面会标注估算）。
- 两份样本一起导入时：交易净盈亏 **+$1,865.25**（`$2,583.50 − $207.70 − $510.55`），90% 分成后 **+$1,678.72**，11 个交易日（7 盈 4 亏），期末余额 **$51,865.25**。

## 快速开始

环境：Windows 10/11、Node.js 22+、Rust stable（MSVC）、Visual Studio Build Tools（C++ 桌面开发）、WebView2 Runtime。

```bash
npm install
npm run tauri dev        # 启动桌面应用（真实 Rust/SQLite 后端）
```

也可以不启动桌面壳，直接在浏览器开发：

```bash
npm run dev              # http://localhost:5173，使用内置 mock 适配器（数据在浏览器 localStorage）
```

连接真实 Rust HTTP 后端：

```bash
cargo run -p propstats-server -- --port 8787 --db ./data/propstats.db --reset
# 另开终端：
set VITE_API_MODE=http && npm run dev
```

（PowerShell 用 `$env:VITE_API_MODE="http"; npm run dev`。）

首次打开为空账本，可在总览点击「载入示例数据」导入 `samples/` 中的真实样本，或按「设置 → 新建机构 → 新建账号」开始；出金与成本由用户手动录入。

### 构建安装包

```bash
npm run tauri build
```

产物位于根工作区 `target/release/bundle/`：

- `target/release/bundle/nsis/PropStats_0.1.0_x64-setup.exe`（NSIS 安装程序）
- `target/release/bundle/msi/PropStats_0.1.0_x64_en-US.msi`（MSI 安装包）
- 可执行文件：`target/release/propstats.exe`

## 数据存储

- 桌面应用：Tauri `app_data_dir()/propstats.db`（Windows 通常为 `%APPDATA%\com.propstats.desktop\propstats.db`）。
- 开发 HTTP 服务：由 `--db` 指定，默认 `./propstats.db`。
- 单用户本地账本；基准货币 USD，显示货币偏好、最近汇率、来源与手动覆盖状态保存在本机浏览器/WebView 的 localStorage。

## 项目结构

```
crates/propstats-core/     Rust 核心：SQLite schema、账本/分成/指标、Tradovate 解析与导入、全部命令
server/                    propstats-server：本地 HTTP API（POST /api/:command，GET /healthz）
src-tauri/                 Tauri 2 桌面壳（api_dispatch 调用共享 dispatcher，窗口 1440×900 深色）
src/
  pages/                   Dashboard / Accounts / AccountDetail / Cash / Import / Settings
  features/                各业务域组件、抽屉、图表、导入向导
  components/ui|layout/    设计系统、共享组件、侧边栏/顶栏、Ctrl+K 命令面板
  lib/                     types.ts 契约、api.ts 传输层、mock.ts、format.ts、query.tsx
tests/ + scripts/qa/       Playwright 冒烟/E2E、三档截图脚本
docs/                      SPEC.md 接口与口径契约、BACKEND.md、QA.md
samples/                   用户提供的 Tradovate 样本
```

## 验证

```bash
cargo test --workspace          # Rust 核心测试（15 项）
npm test                        # Vitest（mock 口径）
npm run build                   # tsc + Vite 构建
npx playwright test --project=chrome-mock     # Playwright（mock）
PW_API_MODE=http npx playwright test --project=chrome-http   # 真实后端 E2E
node scripts/qa/screenshots.mjs # 1440/1024/768 六页截图 + report.json
```

## 主要限制（v1）

- 账本基准货币为 USD；显示货币支持 USD / CNY 参考汇率折算（免费公开接口每日自动更新，周末/节假日为最近交易日汇率，不构成真实结算汇率），无其他币种与税务申报。
- 导入按 Tradovate 当前样本格式实现（`Performance.csv` / `Cash History.csv`）；Orders/Fills 或其他券商格式暂未支持。
- 出金/成本手动录入；Cash History 中的未知资金类型需人工指定归类，不会自动创建出金记录。
- 撤销导入会移除该次导入写入的流水与交易，但保留期间新建的账号与别名。
- 无云同步、无实时券商 API；数据仅在本机。
