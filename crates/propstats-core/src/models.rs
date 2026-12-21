//! Wire models. Field names are camelCase to match `src/lib/types.ts`.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

macro_rules! string_enum {
    ($name:ident { $($variant:ident => $text:literal),+ $(,)? }) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
        pub enum $name {
            $(#[serde(rename = $text)] $variant),+
        }
        impl $name {
            pub fn as_str(self) -> &'static str {
                match self { $($name::$variant => $text),+ }
            }
            pub fn parse(s: &str) -> Option<Self> {
                match s { $($text => Some($name::$variant),)+ _ => None }
            }
        }
    };
}

string_enum!(AccountStatus {
    Eval => "eval",
    Funded => "funded",
    Live => "live",
    Blown => "blown",
    Closed => "closed",
});
impl AccountStatus {
    pub fn is_active(self) -> bool {
        matches!(self, AccountStatus::Eval | AccountStatus::Funded | AccountStatus::Live)
    }
}

string_enum!(SplitSource {
    FirmDefault => "firm_default",
    AccountType => "account_type",
    AccountOverride => "account_override",
});

string_enum!(CostCategory {
    Purchase => "purchase",
    Activation => "activation",
    Reset => "reset",
    Monthly => "monthly",
    Data => "data",
    Other => "other",
    Refund => "refund",
});
impl CostCategory {
    pub fn label(self) -> &'static str {
        match self {
            CostCategory::Purchase => "购买账号",
            CostCategory::Activation => "激活费用",
            CostCategory::Reset => "重置费用",
            CostCategory::Monthly => "月费",
            CostCategory::Data => "数据 / 平台费",
            CostCategory::Other => "其他费用",
            CostCategory::Refund => "费用返还",
        }
    }
}

string_enum!(PayoutStatus {
    Pending => "pending",
    Paid => "paid",
    Cancelled => "cancelled",
});

string_enum!(CashEventKind {
    TradePnl => "trade_pnl",
    Commission => "commission",
    Adjustment => "adjustment",
    Funding => "funding",
    Transfer => "transfer",
    OtherFee => "other_fee",
    OtherIncome => "other_income",
    Ignore => "ignore",
});
impl CashEventKind {
    pub fn contributes_pnl(self) -> bool {
        matches!(
            self,
            CashEventKind::TradePnl
                | CashEventKind::Commission
                | CashEventKind::Adjustment
                | CashEventKind::OtherFee
                | CashEventKind::OtherIncome
        )
    }
}

string_enum!(ReportType {
    Performance => "performance",
    CashHistory => "cash_history",
});

string_enum!(PnlSource {
    Ledger => "ledger",
    Trades => "trades",
    Manual => "manual",
});

/* ----------------------------- Entities ----------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Firm {
    pub id: String,
    pub name: String,
    pub default_split_bps: i64,
    pub notes: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountType {
    pub id: String,
    pub firm_id: String,
    pub name: String,
    pub split_bps: Option<i64>,
    pub sort_order: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountAlias {
    pub id: String,
    pub account_id: String,
    pub provider: String,
    pub external_id: String,
    pub label: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountBasic {
    pub id: String,
    pub firm_id: String,
    pub firm_name: String,
    pub account_type_id: Option<String>,
    pub account_type_name: Option<String>,
    pub name: String,
    pub size_cents: i64,
    pub status: AccountStatus,
    pub opened_on: String,
    pub closed_on: Option<String>,
    pub notes: String,
    pub created_at: String,
    pub current_split_bps: i64,
    pub current_split_source: SplitSource,
    pub aliases: Vec<AccountAlias>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitRate {
    pub id: String,
    pub account_id: String,
    pub effective_from: String,
    pub split_bps: i64,
    pub source: SplitSource,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusHistoryEntry {
    pub id: String,
    pub account_id: String,
    pub status: AccountStatus,
    pub changed_at: String,
}

/* ----------------------------- Metrics ----------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MetricSummary {
    pub from: Option<String>,
    pub to: Option<String>,
    pub total_costs_cents: i64,
    pub paid_out_cents: i64,
    pub pending_out_cents: i64,
    pub cash_net_cents: i64,
    pub paid_out_gross_cents: i64,
    pub gross_trade_pnl_cents: i64,
    pub commission_cents: i64,
    pub adjustment_cents: i64,
    pub manual_pnl_cents: i64,
    pub other_cents: i64,
    pub pre_split_pnl_cents: i64,
    pub after_split_pnl_cents: i64,
    pub pre_split_net_cents: i64,
    pub after_split_net_cents: i64,
    pub trading_days: i64,
    pub profitable_days: i64,
    pub loss_days: i64,
    pub has_estimated_days: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPnlRow {
    pub date: String,
    pub pre_split_cents: i64,
    pub after_split_cents: i64,
    pub gross_trade_pnl_cents: i64,
    pub commission_cents: i64,
    pub adjustment_cents: i64,
    pub manual_pnl_cents: i64,
    pub other_cents: i64,
    pub effective_split_bps: Option<i64>,
    pub is_estimated: bool,
    pub sources: Vec<PnlSource>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub account_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashFlowRow {
    pub date: String,
    pub costs_cents: i64,
    pub payouts_cents: i64,
    pub net_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FirmBreakdown {
    pub firm_id: String,
    pub name: String,
    pub account_count: i64,
    pub active_account_count: i64,
    pub total_costs_cents: i64,
    pub paid_out_cents: i64,
    pub pending_out_cents: i64,
    pub cash_net_cents: i64,
    pub pre_split_pnl_cents: i64,
    pub after_split_pnl_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityItem {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub detail: String,
    pub date: String,
    pub amount_cents: Option<i64>,
    pub account_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataRange {
    pub start: Option<String>,
    pub end: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountSummary {
    #[serde(flatten)]
    pub basic: AccountBasic,
    pub summary: MetricSummary,
    pub latest_balance_cents: Option<i64>,
    pub latest_balance_date: Option<String>,
    pub trade_count: i64,
    pub win_trade_count: i64,
    pub last_activity_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CostEntry {
    pub id: String,
    pub account_id: Option<String>,
    pub firm_id: Option<String>,
    pub account_name: Option<String>,
    pub firm_name: Option<String>,
    pub category: CostCategory,
    pub amount_cents: i64,
    pub incurred_on: String,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PayoutEntry {
    pub id: String,
    pub account_id: String,
    pub account_name: String,
    pub firm_id: String,
    pub firm_name: String,
    pub requested_on: String,
    pub paid_on: Option<String>,
    pub gross_cents: i64,
    pub net_cents: Option<i64>,
    pub status: PayoutStatus,
    pub note: String,
    pub created_at: String,
    pub expected_net_cents: i64,
    pub expected_split_bps: i64,
    pub actual_ratio_bps: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ManualPnlEntry {
    pub id: String,
    pub account_id: String,
    pub account_name: String,
    pub trade_date: String,
    pub amount_cents: i64,
    pub note: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TradeRow {
    pub id: String,
    pub account_id: String,
    pub batch_id: String,
    pub symbol: String,
    pub qty: i64,
    pub buy_fill_id: String,
    pub sell_fill_id: String,
    pub buy_price: String,
    pub sell_price: String,
    pub pnl_cents: i64,
    pub bought_at: String,
    pub sold_at: String,
    pub exit_at: String,
    pub duration_sec: i64,
    pub trade_date: String,
    pub matched_ledger: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportFileSummary {
    pub gross_trade_pnl_cents: i64,
    pub commission_cents: i64,
    pub adjustment_cents: i64,
    pub other_cents: i64,
    pub net_pnl_cents: i64,
    pub funding_cents: i64,
    pub starting_balance_cents: Option<i64>,
    pub ending_balance_cents: Option<i64>,
    pub balance_chain_ok: Option<bool>,
    pub trade_count: i64,
    pub win_trade_count: i64,
    pub matched_trades: i64,
    pub unmatched_trades: i64,
    pub zero_pnl_trades: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportBatch {
    pub id: String,
    pub group_id: String,
    pub file_name: String,
    pub file_hash: String,
    pub report_type: ReportType,
    pub account_id: Option<String>,
    pub account_name: Option<String>,
    pub imported_at: String,
    pub period_start: Option<String>,
    pub period_end: Option<String>,
    pub row_count: i64,
    pub new_count: i64,
    pub duplicate_count: i64,
    pub error_count: i64,
    pub status: String,
    pub rolled_back_at: Option<String>,
    pub summary: ImportFileSummary,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportGroupTotals {
    pub row_count: i64,
    pub new_count: i64,
    pub duplicate_count: i64,
    pub error_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportGroup {
    pub group_id: String,
    pub imported_at: String,
    pub status: String,
    pub files: Vec<ImportBatch>,
    pub totals: ImportGroupTotals,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountDetail {
    pub account: AccountSummary,
    pub firm: Firm,
    pub account_type: Option<AccountType>,
    #[serde(rename = "splitRates")]
    pub split_rates: Vec<SplitRate>,
    #[serde(rename = "dailyPnl")]
    pub daily_pnl: Vec<DailyPnlRow>,
    pub costs: Vec<CostEntry>,
    pub payouts: Vec<PayoutEntry>,
    #[serde(rename = "manualPnl")]
    pub manual_pnl: Vec<ManualPnlEntry>,
    pub trades: Vec<TradeRow>,
    pub imports: Vec<ImportBatch>,
    #[serde(rename = "statusHistory")]
    pub status_history: Vec<StatusHistoryEntry>,
}

/* ----------------------------- Import API ----------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFileInput {
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case", rename_all_fields = "camelCase")]
pub enum ExternalAccountResolution {
    Existing {
        account_id: String,
    },
    Create {
        firm_id: String,
        name: String,
        #[serde(default)]
        account_type_id: Option<String>,
        size_cents: i64,
        #[serde(default)]
        initial_split_bps: Option<i64>,
        #[serde(default)]
        opened_on: Option<String>,
        #[serde(default)]
        status: Option<AccountStatus>,
    },
    Skip,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportRequest {
    #[serde(default)]
    pub files: Vec<ImportFileInput>,
    #[serde(default)]
    pub resolutions: HashMap<String, ExternalAccountResolution>,
    #[serde(default)]
    pub performance_assignments: HashMap<String, String>,
    #[serde(default)]
    pub type_mappings: HashMap<String, CashEventKind>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportFileSummaryPreview {
    pub gross_trade_pnl_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPreviewItem {
    pub date: String,
    pub label: String,
    pub amount_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewFile {
    pub file_name: String,
    pub file_hash: String,
    pub report_type: Option<ReportType>,
    pub period_start: Option<String>,
    pub period_end: Option<String>,
    pub row_count: i64,
    pub new_count: i64,
    pub duplicate_count: i64,
    pub skipped_count: i64,
    pub error_count: i64,
    pub account_external_id: Option<String>,
    pub resolved_account_id: Option<String>,
    pub resolved_account_name: Option<String>,
    pub needs_account: bool,
    pub already_imported: bool,
    pub summary: ImportFileSummary,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
    pub daily_preview: Vec<DailyPreviewItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportExternalAccount {
    pub external_id: String,
    pub existing_account_id: Option<String>,
    pub existing_account_name: Option<String>,
    pub currency: String,
    pub row_count: i64,
    pub period_start: Option<String>,
    pub period_end: Option<String>,
    pub suggested_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportUnknownCashType {
    pub raw_type: String,
    pub count: i64,
    pub total_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportTotals {
    pub row_count: i64,
    pub new_rows: i64,
    pub duplicate_rows: i64,
    pub skipped_rows: i64,
    pub error_rows: i64,
    pub new_cash_events: i64,
    pub new_trades: i64,
    pub gross_trade_pnl_cents: i64,
    pub commission_cents: i64,
    pub adjustment_cents: i64,
    pub other_cents: i64,
    pub net_pnl_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreviewResponse {
    pub files: Vec<ImportPreviewFile>,
    pub external_accounts: Vec<ImportExternalAccount>,
    pub unknown_cash_types: Vec<ImportUnknownCashType>,
    pub totals: ImportTotals,
    pub warnings: Vec<String>,
    pub errors: Vec<String>,
    pub can_commit: bool,
    pub blocking_reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCommitResponse {
    pub group_id: String,
    pub files: Vec<ImportBatch>,
    pub accounts_created: Vec<AccountSummary>,
    pub new_cash_events: i64,
    pub new_trades: i64,
    pub duplicate_rows: i64,
    pub net_pnl_cents: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RollbackResponse {
    pub removed_cash_events: i64,
    pub removed_trades: i64,
}

/* ----------------------------- Bootstrap & misc ----------------------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapCounts {
    pub accounts: i64,
    pub active_accounts: i64,
    pub costs: i64,
    pub payouts: i64,
    pub import_groups: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapResponse {
    pub firms: Vec<Firm>,
    pub account_types: Vec<AccountType>,
    pub accounts: Vec<AccountBasic>,
    pub counts: BootstrapCounts,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardRequest {
    #[serde(default)]
    pub from: Option<String>,
    #[serde(default)]
    pub to: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DashboardResponse {
    pub summary: MetricSummary,
    pub daily_pnl: Vec<DailyPnlRow>,
    pub cash_flows: Vec<CashFlowRow>,
    pub firms: Vec<FirmBreakdown>,
    pub accounts: Vec<AccountSummary>,
    pub recent_activity: Vec<ActivityItem>,
    pub data_range: DataRange,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CashLedgerResponse {
    pub costs: Vec<CostEntry>,
    pub payouts: Vec<PayoutEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeedDemoResponse {
    pub seeded: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SaveFirmInput {
    #[serde(default)]
    pub id: Option<String>,
    pub name: String,
    pub default_split_bps: i64,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveAccountTypeInput {
    #[serde(default)]
    pub id: Option<String>,
    pub firm_id: String,
    pub name: String,
    #[serde(default)]
    pub split_bps: Option<i64>,
    #[serde(default)]
    pub sort_order: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InitialCostInput {
    #[serde(default)]
    pub category: Option<CostCategory>,
    pub amount_cents: i64,
    pub incurred_on: String,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAccountInput {
    pub firm_id: String,
    #[serde(default)]
    pub account_type_id: Option<String>,
    pub name: String,
    pub size_cents: i64,
    pub status: AccountStatus,
    pub opened_on: String,
    #[serde(default)]
    pub closed_on: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub initial_split_bps: Option<i64>,
    #[serde(default)]
    pub initial_cost: Option<InitialCostInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccountInput {
    pub id: String,
    pub firm_id: String,
    #[serde(default)]
    pub account_type_id: Option<String>,
    pub name: String,
    pub size_cents: i64,
    pub opened_on: String,
    #[serde(default)]
    pub closed_on: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetAccountStatusInput {
    pub account_id: String,
    pub status: AccountStatus,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SetAccountSplitInput {
    pub account_id: String,
    pub effective_from: String,
    pub split_bps: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSplitDefaultsInput {
    pub firm_id: String,
    pub effective_from: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveCostInput {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub account_id: Option<String>,
    #[serde(default)]
    pub firm_id: Option<String>,
    pub category: CostCategory,
    pub amount_cents: i64,
    pub incurred_on: String,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePayoutInput {
    #[serde(default)]
    pub id: Option<String>,
    pub account_id: String,
    pub requested_on: String,
    #[serde(default)]
    pub paid_on: Option<String>,
    pub gross_cents: i64,
    #[serde(default)]
    pub net_cents: Option<i64>,
    pub status: PayoutStatus,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveManualPnlInput {
    #[serde(default)]
    pub id: Option<String>,
    pub account_id: String,
    pub trade_date: String,
    pub amount_cents: i64,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ListManualPnlInput {
    #[serde(default)]
    pub account_id: Option<String>,
}
